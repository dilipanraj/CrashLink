"""Synthetic local fixtures only. Reuse Phase 4's socket-only PostgreSQL guard."""

from datetime import UTC, datetime, timedelta
from types import SimpleNamespace
from uuid import uuid4

import pytest
import test_ambulances
from fastapi import FastAPI
from fastapi.testclient import TestClient
from pydantic import ValidationError
from sqlalchemy import Float, literal, select

from app.database import get_db
from app.models import AmbulanceDispatch as Dispatch
from app.models import Incident, User
from app.routes.analytics import create_analytics_router
from app.services.analytics_service import Analytics, Filters, grid
from app.utils.demo_data import ACCOUNTS, build, stable

engine = test_ambulances.engine
demo = test_ambulances.demo

PATHS = ["summary", "hotspots", "hourly", "daily", "locations", "response-times"]
MIDNIGHT = datetime(2026, 10, 1, 18, 30, tzinfo=UTC)


@pytest.mark.parametrize(
    "invalid",
    [
        {"dataset": "PRIVATE"},
        {"start_at": "2026-01-01T10:00:00"},
        {"start_at": MIDNIGHT, "end_at": MIDNIGHT},
        {"limit": 101},
        {"severity": "EXTREME"},
        {"status": "CLOSED"},
        {"incident_type": "OTHER"},
        {"offset": -1},
    ],
)
def test_query_validation(invalid):
    with pytest.raises(ValidationError):
        Filters(**invalid)


@pytest.fixture
def api(demo):
    actor = SimpleNamespace(id=demo.admin, role="ADMIN")
    app = FastAPI()

    def sessions():
        with demo.sessions() as db:
            yield db

    app.dependency_overrides[get_db] = sessions
    app.include_router(create_analytics_router(lambda: actor), prefix="/api/v1")
    with TestClient(app, base_url="http://testserver/api/v1/analytics/") as c:
        yield c, actor


def test_admin_only(api, demo):
    c, actor = api
    assert len(c.app.openapi()["paths"]) == 6
    actor.id = demo.driver
    for path in PATHS:
        assert c.get(path).status_code == 403
    actor.id = demo.admin
    with demo.sessions.begin() as db:
        db.get(User, demo.admin).is_active = False
    assert c.get("summary").status_code == 403


def test_empty_and_invalid(api):
    c, _ = api
    for path in PATHS:
        assert (
            c.get(
                path,
                params={"start_at": "2026-01-01T00:00Z", "end_at": "2025-01-01T00:00Z"},
            ).status_code
            == 422
        )
        r = c.get(path)
        assert r.status_code == 200 and "no-store" in r.headers["cache-control"]
        data = r.json()["data"]
        if path == "response-times":
            assert (
                data["response"]["mean"] is None
                and data["resolution"]["sample_size"] == 0
            )
        else:
            assert data["total"] == 0


def test_generated_history(api, demo):
    c, _ = api
    seed = build({k: stable(k) for k in ACCOUNTS})
    with demo.sessions.begin() as db:
        for row in seed["incidents"]:
            db.add(
                Incident(**(row | {"reported_by": demo.victim, "victim_user_id": None}))
            )
        db.flush()
        for row in seed["ambulance_dispatches"]:
            db.add(Dispatch(**(row | {"ambulance_id": demo.uid, "hospital_id": None})))

    def get(path, **params):
        r = c.get(path, params={"limit": 100, **params})
        assert r.status_code == 200
        return r.json()["data"]

    summary = get("summary")
    n = len(seed["incidents"])
    assert summary["total"] == summary["resolved"] == n
    assert summary["by_source"]["SIMULATED_CRASH"] == 50
    assert get("summary", dataset="ALL_DEMO")["total"] == n + 2
    assert get("summary", dataset="LIVE_DEMO")["total"] == 2
    assert get("summary", source="WITNESS_REPORT")["total"] == 50
    for path in ["hourly", "daily", "locations"]:
        series = get(path)
        assert sum(x["count"] for x in series["items"]) == n
        assert get(path, offset=1000)["total"] == series["total"]
    points = get("hotspots")["points"]
    assert sum(p["weight"] for p in points) == n
    times = get("response-times")
    assert times["response"]["sample_size"] == n
    assert times["response"]["mean"] == pytest.approx(
        sum(
            (d["arrived_at"] - d["assigned_at"]).total_seconds()
            for d in seed["ambulance_dispatches"]
        )
        / n
    )


def test_local_time_and_privacy(api, demo):
    c, _ = api
    with demo.sessions.begin() as db:
        for i, uid in enumerate([demo.iid, demo.second]):
            item = db.get(Incident, uid)
            item.detected_at = MIDNIGHT - timedelta(seconds=i)
            item.latitude = 13.01234 + i * 0.001
            item.longitude = 80.01234
            item.location_name = "private street address"
            item.severity_level = "HIGH" if i else None
    params = {"dataset": "LIVE_DEMO"}

    def get(path, **extra):
        r = c.get(path, params=params | extra)
        assert (
            "private street" not in r.text
            and str(demo.iid) not in r.text
            and "13.01234" not in r.text
        )
        return r.json()["data"]

    assert get("daily")["items"] == [
        {"day": "2026-10-01", "count": 1},
        {"day": "2026-10-02", "count": 1},
    ]
    assert [row["hour"] for row in get("hourly")["items"]] == [0, 23]
    assert get("locations")["items"] == [{"location": "Other / unknown", "count": 2}]
    point = get("hotspots")["points"][0]
    assert (
        point["latitude"] == 13.015
        and point["count"] == 2
        and point["by_severity"]["UNKNOWN"] == 1
    )
    assert (
        get("summary", start_at=MIDNIGHT.isoformat(), severity="UNKNOWN")["total"] == 1
    )
    assert (
        get("summary", end_at=MIDNIGHT.isoformat(), status="ACTIVE", severity="HIGH")[
            "total"
        ]
        == 1
    )
    assert get("summary", incident_type="MEDICAL_EMERGENCY")["total"] == 0
    with demo.sessions.begin() as db:
        db.get(Incident, demo.iid).status = "CANCELLED"
        db.get(Incident, demo.second).status = "POSSIBLE_CRASH"
    assert get("summary")["total"] == 0


def test_bad_coordinates(demo):
    with demo.sessions() as db:
        for a, b in [(None, 1), (91, 1), (1, -181), (float("nan"), 1)]:
            valid, _, _ = grid(literal(a, Float), literal(b, Float), 100)
            assert not db.scalar(select(valid))


def test_durations(demo):
    with demo.sessions.begin() as db:
        incident = db.get(Incident, demo.iid)
        incident.detected_at = incident.confirmed_at = MIDNIGHT
        incident.status = "RESOLVED"
        incident.resolved_at = MIDNIGHT + timedelta(minutes=20)
        for status, seconds in [
            ("COMPLETED", 90),
            ("CANCELLED", 20),
            ("DECLINED", 1),
            ("COMPLETED", None),
            ("COMPLETED", -2),
            ("COMPLETED", 300),
            ("EN_ROUTE", None),
        ]:
            db.add(
                Dispatch(
                    id=uuid4(),
                    incident_id=demo.iid,
                    ambulance_id=demo.uid,
                    status=status,
                    assigned_at=MIDNIGHT,
                    arrived_at=MIDNIGHT + timedelta(seconds=seconds)
                    if seconds
                    else None,
                    accepted_at=MIDNIGHT + timedelta(seconds=320)
                    if seconds == 300
                    else None,
                )
            )
        db.flush()
        s = Analytics(db, Filters(dataset="ALL_DEMO"))
        result = s.response_times()
        assert result["dispatches"] == 7
        assert (
            result["response"]["sample_size"] == 1 and result["response"]["mean"] == 90
        )
        assert result["resolution"]["mean"] == 1200
        incident.resolved_at = MIDNIGHT - timedelta(seconds=1)
        db.flush()
        assert s.response_times()["resolution"]["mean"] is None


def test_shared_demo_boundary(api, demo):
    client, _ = api
    with demo.sessions.begin() as db:
        db.get(Incident, demo.iid).demo_mode = False
        db.get(Incident, demo.second).incident_type = "MEDICAL_EMERGENCY"
    for path in PATHS:
        data = client.get(
            path, params={"dataset": "ALL_DEMO", "incident_type": "ROAD_ACCIDENT"}
        ).json()["data"]
        if path == "response-times":
            assert data["dispatches"] == 0
        else:
            assert data["total"] == 0
