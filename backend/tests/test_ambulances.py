"""Only run DB cases against a disposable, socket-only local PostgreSQL cluster."""

import os
from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta
from pathlib import Path
from threading import Barrier
from types import SimpleNamespace
from uuid import UUID, uuid4

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from pydantic import ValidationError
from sqlalchemy import URL, create_engine, func, select, text
from sqlalchemy.orm import sessionmaker
from sqlalchemy.schema import CreateIndex, CreateTable

from app.base import Base
from app.database import get_db
from app.models import (
    Alert,
    Ambulance,
    AuditLog,
    Hospital,
    HospitalAvailability,
    HospitalPrealert,
    Incident,
    IncidentEvent,
    User,
)
from app.models import AmbulanceDispatch as Dispatch
from app.routes.ambulances import Location, create_ambulance_router
from app.services.ambulance_service import AmbulanceService, DispatchError, utcnow
from app.services.routing_service import estimate, haversine_km


def test_haversine():
    assert haversine_km(0, 0, 0, 0) == 0
    assert haversine_km(0, 179, 0, -179) == pytest.approx(222.39, abs=0.01)
    assert estimate(2, 30)["estimated_arrival_minutes"] == 4


@pytest.mark.parametrize(
    "bad",
    [
        {"latitude": 91},
        {"longitude": -181},
        {"accuracy": -1},
        {"accuracy": float("nan")},
        {"location_updated_at": "2025-01-01T12:00:00"},
    ],
)
def test_bad_fix(bad):
    with pytest.raises(ValidationError):
        Location(**({"latitude": 0, "longitude": 0, "accuracy": 1} | bad))


@pytest.fixture(scope="module")
def engine():
    root = os.getenv("CRASHLINK_TEST_SOCKET")
    if not root:
        pytest.skip("Disposable local PostgreSQL socket required")
    path = Path(root).resolve()
    assert (
        path.is_absolute()
        and path.name.startswith("cldispatch.")
        and (path / ".s.PGSQL.55472").is_socket()
    )
    engine = create_engine(
        URL.create(
            "postgresql+psycopg", host=str(path), port=55472, database="postgres"
        )
    )
    with engine.begin() as c:
        assert Path(c.scalar(text("SHOW data_directory"))).resolve() == path / "pg"
        assert c.scalar(text("SELECT inet_server_addr() IS NULL"))
        c.execute(text("CREATE SCHEMA IF NOT EXISTS auth"))
        c.execute(text("CREATE TABLE IF NOT EXISTS auth.users(id uuid primary key)"))
    yield engine
    engine.dispose()


@pytest.fixture
def demo(engine):
    name = "test_" + uuid4().hex
    with engine.begin() as c:
        c.execute(text(f"CREATE SCHEMA {name}"))
        c.execute(text(f"SET LOCAL search_path TO {name}"))
        for table in Base.metadata.sorted_tables:
            c.execute(CreateTable(table))
            for index in table.indexes:
                c.execute(CreateIndex(index))
    sessions = sessionmaker(
        engine.execution_options(schema_translate_map={None: name}), autoflush=False
    )
    roles = [
        "ADMIN",
        "AMBULANCE_DRIVER",
        "AMBULANCE_DRIVER",
        "VICTIM",
        "VICTIM",
        "HOSPITAL_STAFF",
    ]
    admin, driver, other, victim, stranger, staff = actors = [uuid4() for _ in roles]
    uid, spare = sorted([uuid4(), uuid4()])
    iid, second, hid = uuid4(), uuid4(), uuid4()
    with sessions.begin() as db:
        for who, role in zip(actors, roles):
            db.execute(text("INSERT INTO auth.users VALUES (:who)"), {"who": who})
            db.add(
                User(
                    id=who, full_name="Demo", email=f"{who}@example.invalid", role=role
                )
            )
        db.flush()
        for unit, who in [(uid, driver), (spare, other)]:
            db.add(
                Ambulance(
                    id=unit,
                    driver_user_id=who,
                    vehicle_number=unit.hex[:20],
                    ambulance_type="DEMO",
                    status="AVAILABLE",
                    latitude=1,
                    longitude=1,
                    location_updated_at=utcnow(),
                )
            )
        for i in [iid, second]:
            db.add(
                Incident(
                    id=i,
                    incident_code=i.hex[:20],
                    reported_by=victim,
                    source="MANUAL_SOS",
                    incident_type="ROAD_ACCIDENT",
                    severity_reasons=[],
                    latitude=1,
                    longitude=2,
                    location_source="GPS", location_recorded_at=utcnow(),
                    idempotency_key=i.hex,
                    status="ACTIVE",
                )
            )
        db.add(
            Hospital(
                id=hid,
                staff_user_id=staff,
                name="Demo",
                address="Demo",
                latitude=1,
                longitude=1,
                capabilities=[],
            )
        )
        db.flush()
        db.add(
            HospitalAvailability(
                hospital_id=hid,
                accepting_patients=True,
                emergency_beds_available=1,
                icu_beds_available=0,
            )
        )
    return SimpleNamespace(
        sessions=sessions,
        admin=admin,
        driver=driver,
        other=other,
        victim=victim,
        stranger=stranger,
        staff=staff,
        uid=uid,
        spare=spare,
        iid=iid,
        second=second,
        hid=hid,
    )


def test_matching(demo):
    d = demo
    with d.sessions.begin() as db:
        s = AmbulanceService(db, d.admin)
        assert s.nearby(d.iid)["items"][0]["ambulance_id"] == d.uid
        unit = db.get(Ambulance, d.uid)
        unit.longitude = 0
        db.flush()
        assert s.nearby(d.iid)["items"][0]["ambulance_id"] == d.spare
        unit.location_updated_at = utcnow() - timedelta(minutes=5)
        db.get(User, d.other).is_active = False
        db.flush()
        with pytest.raises(DispatchError, match="Ambulance unavailable"):
            s.reserve(d.iid)
        db.get(Incident, d.iid).status = "CANCELLED"
        db.flush()
        with pytest.raises(DispatchError, match="Incident not active"):
            s.reserve(d.iid)


def test_driver_gps(demo):
    d = demo
    with d.sessions.begin() as db:
        s = AmbulanceService(db, d.driver)
        s.availability("OFFLINE")
        db.flush()
        assert len(AmbulanceService(db, d.admin).nearby(d.iid)["items"]) == 1
        s.availability("AVAILABLE")
        db.flush()
        for seconds in (-100, 100):
            with pytest.raises(DispatchError):
                s.location(
                    Location(
                        latitude=0,
                        longitude=0,
                        accuracy=1,
                        location_updated_at=utcnow() + timedelta(seconds=seconds),
                    )
                )
        assert not s.location(Location(latitude=0, longitude=0, accuracy=2))["stale"]


@pytest.mark.parametrize(
    "same_incident,same_unit", [(True, True), (True, False), (False, True)]
)
def test_concurrent(demo, same_incident, same_unit):
    d = demo
    gate = Barrier(2, timeout=5)

    def race(pair):
        try:
            with d.sessions.begin() as db:
                s = AmbulanceService(db, d.admin)
                gate.wait()
                return s.reserve(*pair).id
        except DispatchError as exc:
            return exc.code

    with ThreadPoolExecutor(2) as pool:
        results = list(
            pool.map(
                race,
                [
                    (d.iid, d.uid),
                    (
                        d.iid if same_incident else d.second,
                        d.uid if same_unit else d.spare,
                    ),
                ],
            )
        )
    with d.sessions() as db:
        row = db.scalars(select(Dispatch)).one()
        assert results.count(row.id) == (2 if same_incident and same_unit else 1)
        if not same_incident:
            assert "AMBULANCE_UNAVAILABLE" in results
        if not same_unit:
            assert "DISPATCH_CONFLICT" in results
        for table in [Alert, IncidentEvent, AuditLog]:
            assert db.scalar(select(func.count()).select_from(table)) == 1


def test_decline_cancel_and_retry(demo):
    d = demo
    with d.sessions.begin() as db:
        admin = AmbulanceService(db, d.admin)
        first = admin.reserve(d.iid)
        AmbulanceService(db, d.driver).transition(first.id, "DECLINED")
        assert first.ambulance.status == "AVAILABLE"
        assert admin.reserve(d.iid).id == first.id
        second = admin.reserve(d.iid, d.spare)
        admin.transition(second.id, "CANCELLED")
        assert second.ambulance.status == "AVAILABLE"
        third = admin.reserve(d.iid, d.spare, uuid4())
        db.get(Incident, d.iid).status = "RESOLVED"
        db.flush()
        AmbulanceService(db, d.victim).cancel_for_closure(d.iid)
        assert third.status == "CANCELLED" and third.ambulance.status == "AVAILABLE"


def test_handover(demo):
    d = demo
    with d.sessions.begin() as db:
        dispatch = AmbulanceService(db, d.victim).reserve(d.iid, automatic=True)
        s = AmbulanceService(db, d.driver)
        for status in ["ACCEPTED", "EN_ROUTE", "ON_SCENE", "PATIENT_PICKED_UP"]:
            s.transition(dispatch.id, status)
            assert dispatch.ambulance.status == "BUSY"
        with pytest.raises(DispatchError, match="Accepted hospital required"):
            s.transition(dispatch.id, "TRANSPORTING")
        alert = HospitalPrealert(
            hospital_id=d.hid,
            incident_id=d.iid,
            status="ACCEPTED",
            emergency_summary="Demo",
        )
        db.add(alert)
        db.flush()
        AmbulanceService(db, d.staff).attach_destination(dispatch.id, d.hid)
        s.transition(dispatch.id, "TRANSPORTING")
        assert s.detail(dispatch.id)["destination"]["id"] == d.hid
        with pytest.raises(DispatchError, match="Handover required"):
            s.transition(dispatch.id, "COMPLETED")
        alert.status = "PATIENT_ARRIVED"
        db.flush()
        s.transition(dispatch.id, "COMPLETED")
        assert dispatch.ambulance.status == "AVAILABLE"
        assert (
            dispatch.accepted_at
            <= dispatch.arrived_at
            <= dispatch.patient_picked_up_at
            <= dispatch.completed_at
        )
        assert "incident_location" not in s.detail(dispatch.id)


@pytest.fixture
def api(demo):
    d = demo
    actor = SimpleNamespace(id=d.admin)
    events = []

    async def publish(event):
        # A separate connection must see the change before any notification.
        with d.sessions() as db:
            row = db.get(Dispatch, UUID(event["data"]["dispatch_id"]))
            assert row.status == event["data"]["status"]
            assert set(event["data"]) == {"dispatch_id", "status"}
            events.append(event["event"])

    def session():
        with d.sessions() as db:
            yield db

    app = FastAPI()
    app.dependency_overrides[get_db] = session
    app.include_router(
        create_ambulance_router(lambda: actor, publish), prefix="/api/v1"
    )
    with TestClient(app, base_url="http://testserver/api/v1") as client:
        yield actor, events, client


def test_api_privacy_and_events(demo, api):
    d = demo
    actor, events, c = api
    payload = {"incident_id": str(d.iid)}
    assert c.get("ambulances/nearby", params=payload).status_code == 200
    response = c.post("ambulances/dispatch", json=payload)
    assert response.status_code == 200
    url = "dispatches/" + response.json()["data"]["id"]
    assert events == ["AMBULANCE_DISPATCHED"]
    actor.id = d.other
    assert c.get(url).status_code == 404

    def patch(status):
        return c.patch(url + "/status", json={"status": status})

    assert patch("ACCEPTED").status_code == 403
    actor.id = d.driver
    assert c.get("ambulances/me").json()["data"]["status"] == "RESERVED"
    assert c.get("dispatches/me").json()["data"]["total"] == 1
    assert (
        c.patch("ambulances/me/availability", json={"status": "OFFLINE"}).status_code
        == 409
    )
    assert "incident_location" not in c.get(url).json()["data"]
    assert patch("EN_ROUTE").status_code == 409
    assert patch("CANCELLED").status_code == 403
    accepted = patch("ACCEPTED").json()["data"]["accepted_at"]
    assert patch("ACCEPTED").json()["data"]["accepted_at"] == accepted
    assert "incident_location" in c.get(url).json()["data"]
    assert (
        c.patch(
            "ambulances/me/location",
            json={"latitude": 2, "longitude": 3, "accuracy": 4},
        ).status_code
        == 200
    )
    actor.id = d.stranger
    assert c.get(url).status_code == 404
    actor.id = d.victim
    assert c.post("ambulances/dispatch", json=payload).status_code == 403
    view = c.get(url).json()["data"]
    assert (
        "incident_location" not in view and view["ambulance_location"]["latitude"] == 2
    )
    assert events == [
        "AMBULANCE_DISPATCHED",
        "AMBULANCE_ACCEPTED",
        "AMBULANCE_LOCATION_UPDATED",
    ]
    actor.id = d.admin
    assert patch("CANCELLED").status_code == 200
    actor.id = d.victim
    assert "ambulance_location" not in c.get(url).json()["data"]
    assert events[-1] == "AMBULANCE_STATUS_UPDATED"


def test_commit_rollback(demo, api, monkeypatch):
    from sqlalchemy.exc import SQLAlchemyError

    d = demo
    _, events, c = api

    def fail(db):
        assert db.scalar(select(Dispatch.id))
        raise SQLAlchemyError("synthetic failure")

    monkeypatch.setattr(d.sessions.class_, "commit", fail)
    assert (
        c.post("ambulances/dispatch", json={"incident_id": str(d.iid)}).status_code
        == 503
    )
    with d.sessions() as db:
        assert db.get(Ambulance, d.uid).status == "AVAILABLE"
        for table in [Dispatch, Alert, IncidentEvent, AuditLog]:
            assert db.scalar(select(table.id)) is None
    assert not events


def test_idempotency_key_and_stale_tracking(demo):
    d = demo
    key = uuid4()
    with d.sessions.begin() as db:
        admin = AmbulanceService(db, d.admin)
        dispatch = admin.reserve(d.iid, d.uid, key)
        with pytest.raises(DispatchError, match="Dispatch conflict"):
            admin.reserve(d.iid, d.spare, key)
        AmbulanceService(db, d.driver).transition(dispatch.id, "ACCEPTED")
        view = AmbulanceService(
            db, d.victim, clock=lambda: utcnow() + timedelta(minutes=3)
        ).detail(dispatch.id)
        assert view["stale"] and "ambulance_location" not in view
        admin.transition(dispatch.id, "CANCELLED")
        assert admin.reserve(d.iid, d.uid, key).id == dispatch.id
        assert admin.reserve(d.iid, d.uid, uuid4()).id != dispatch.id


@pytest.mark.parametrize("source", ["UNAVAILABLE", "LEGACY"])
def test_location_gate(demo, source):
    d = demo
    with d.sessions.begin() as db:
        incident = db.get(Incident, d.iid)
        incident.location_source = source
        incident.location_recorded_at = None
        if source == "UNAVAILABLE":
            incident.latitude = incident.longitude = None
        db.flush()
        service = AmbulanceService(db, d.admin)
        for action in (lambda: service.nearby(d.iid), lambda: service.reserve(d.iid),
                       lambda: service.reserve(d.iid, d.uid),
                       lambda: AmbulanceService(db, d.victim).reserve(d.iid, automatic=True)):
            with pytest.raises(DispatchError) as err:
                action()
            assert (err.value.code, err.value.status) == ("LOCATION_REQUIRED", 409)
        assert db.scalar(select(func.count()).select_from(Dispatch)) == 0
        assert db.get(Ambulance, d.uid).status == "AVAILABLE"
        incident.latitude, incident.longitude = 1, 2
        incident.location_source = "MANUAL"
        incident.location_recorded_at = utcnow() - timedelta(minutes=10)
        db.flush()
        dispatch = service.reserve(d.iid, d.uid)
        assert service.reserve(d.iid, d.uid).id == dispatch.id
