"""Phase 6D contract tests against the migrated synthetic PostgreSQL fixture."""

from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, datetime, timedelta
from pathlib import Path
import re
from uuid import uuid4

import jwt
import pytest
from fastapi.testclient import TestClient
from pydantic import ValidationError
from sqlalchemy import text
from sqlalchemy.orm import sessionmaker
from starlette.websockets import WebSocketDisconnect

from app.config import Settings
from app.main import create_app
from app.services.ai_service import Settings as AISettings
from test_incident_location_upgrade import (
    ADMIN,
    IDENTITIES,
    NEW,
    VICTIM,
    engine,  # noqa: F401 - pytest discovers this fixture through seeded
    migrate,
    seeded,  # noqa: F401 - fixture imports
)

AUDIENCE = "authenticated"
ISSUER = "https://example.invalid/auth/v1"
SIGNING_FIXTURE = "phase6c synthetic test " * 2
USERS = {
    role: [value for address, value in IDENTITIES.items() if f"-{role}" in address]
    for role in ("victim", "responder", "hospital", "driver")
}


def token(user, *, expires=300, audience=AUDIENCE):
    now = datetime.now(UTC)
    return jwt.encode(
        {
            "sub": str(user),
            "iss": ISSUER,
            "aud": audience,
            "iat": now,
            "exp": now + timedelta(seconds=expires),
        },
        SIGNING_FIXTURE,
        algorithm="HS256",
    )


def auth(user):
    return {"Authorization": "Bearer " + token(user)}


def verified(response, code=200):
    assert response.status_code == code, response.text
    assert response.json()["success"] is True
    return response.json()["data"]


@pytest.fixture
def running(seeded, monkeypatch):  # noqa: F811 - pytest fixture injection
    migrate(seeded, NEW)
    sessions = sessionmaker(seeded, expire_on_commit=False, autoflush=False)
    monkeypatch.setattr("app.database.SessionLocal", sessions)
    monkeypatch.setattr("app.services.ai_service.Settings.load", lambda: AISettings())
    monkeypatch.setattr("app.main._database_ready", lambda settings: True)
    config = Settings(
        _env_file=None,
        supabase_jwt_issuer=ISSUER,
        supabase_jwt_audience=AUDIENCE,
        supabase_jwt_secret=SIGNING_FIXTURE,
        allow_unknown_incident_location=True,
        rate_limit_default="1000/minute",
        cors_origins="https://client.example.invalid",
    )
    app = create_app(config)
    with TestClient(app) as client:
        yield seeded, app, client


def report(key, source="UNAVAILABLE", **location):
    return {
        "incident_type": "ROAD_ACCIDENT",
        "source": "MANUAL_SOS",
        "idempotency_key": key,
        "location_source": source,
        **location,
    }


def current_fix(source="GPS", *, stamp=None):
    return {
        "location_source": source,
        "latitude": 13.01,
        "longitude": 80.18,
        "recorded_at": (stamp or datetime.now(UTC)).isoformat(),
    }


def test_contract_inventory_and_all_rest_auth_guards(running):
    _, app, client = running
    contract = (
        Path(__file__).resolve().parents[2] / "docs/API_CONTRACT.md"
    ).read_text()

    def normalize(path):
        return re.sub(r"{[^}]+}", "{}", path.removeprefix("/api/v1"))

    registered = {
        (method.upper(), normalize(path))
        for path, operations in app.openapi()["paths"].items()
        for method in operations
    }
    approved = set(re.findall(r"\| (GET|POST|PATCH|DELETE) \| `([^`]+)`", contract))
    expected = {(method, normalize(path)) for method, path in approved}
    assert registered == expected
    assert len(registered) == 56
    for method, path in sorted(registered):
        target = "/api/v1" + path.replace("{}", str(uuid4()))
        response = client.request(
            method, target, params={"incident_id": str(uuid4())}, json={}
        )
        assert response.status_code == (200 if path == "/health" else 401), (
            method,
            path,
        )

    for metric in (
        "summary",
        "hotspots",
        "daily",
        "hourly",
        "locations",
        "response-times",
    ):
        path = "/api/v1/analytics/" + metric
        assert client.get(path, headers=auth(VICTIM)).status_code == 403
        data = verified(client.get(path, headers=auth(ADMIN)))
        assert data["dataset"] == "SYNTHETIC_DEMO"
    assert (
        verified(client.get("/api/v1/analytics/summary", headers=auth(ADMIN)))["total"]
        == 150
    )


def test_environment_and_cors(running, monkeypatch):
    _, _, client = running
    monkeypatch.setenv("SUPABASE_JWT_ISSUER", ISSUER)
    monkeypatch.setenv("SUPABASE_JWT_AUDIENCE", "demo-audience")
    assert Settings(_env_file=None).supabase_audience == "demo-audience"
    with pytest.raises(ValidationError):
        Settings(_env_file=None, supabase_issuer="https://different.invalid")
    with pytest.raises(ValidationError):
        Settings(_env_file=None, cors_origins="*")
    assert not Settings(_env_file=None).allow_unknown_incident_location
    for origin in ("https://client.example.invalid", "https://unrelated.invalid"):
        response = client.options(
            "/api/v1/devices",
            headers={
                "Origin": origin,
                "Access-Control-Request-Method": "POST",
                "Access-Control-Request-Headers": "authorization, idempotency-key, content-type",
            },
        )
        assert (response.headers.get("access-control-allow-origin") == origin) == (
            "client" in origin
        )
    for bad in (token(VICTIM, expires=-1), token(VICTIM, audience="wrong")):
        assert (
            client.get(
                "/api/v1/devices", headers={"Authorization": "Bearer " + bad}
            ).status_code
            == 401
        )


def test_device_ownership(running):
    _, _, client = running
    other = USERS["responder"][0]
    route = "/api/v1/devices"
    result = verified(
        client.post(
            route,
            headers=auth(VICTIM),
            json={
                "device_name": "  Browser A  ",
                "platform": "WEB",
            },
        ),
        201,
    )
    assert result["device_name"] == "Browser A"
    assert set(result) == {"id", "device_name", "platform", "last_seen_at"}
    assert verified(client.get(route, headers=auth(VICTIM)))["items"] == [result]
    for user in (other, ADMIN):
        assert verified(client.get(route, headers=auth(user)))["total"] == 0
    assert (
        client.post(
            route,
            headers=auth(other),
            json={
                "device_name": "Invalid",
                "platform": "WEB",
                "user_id": str(VICTIM),
            },
        ).status_code
        == 422
    )


def ready_responders(db):
    with db.begin() as conn:
        conn.execute(
            text("""
            UPDATE responders SET is_available=true, latitude=13.01, longitude=80.18,
                location_updated_at=now()
        """)
        )


def test_location_recovery_and_simulated_alerts(running):
    db, app, client = running
    ready_responders(db)
    incidents = "/api/v1/incidents"
    body = report("no-pin")
    app.state.settings.allow_unknown_incident_location = False
    assert (
        client.post(incidents, headers=auth(VICTIM), json=body).json()["error_code"]
        == "LOCATION_WRITE_DISABLED"
    )
    app.state.settings.allow_unknown_incident_location = True
    created = verified(client.post(incidents, headers=auth(VICTIM), json=body), 201)
    assert created["latitude"] is None and created["longitude"] is None
    assert (
        created["location_source"] == "UNAVAILABLE" and created["recorded_at"] is None
    )
    iid = created["id"]
    incident = f"{incidents}/{iid}"
    for path in ("responders/nearby", "ambulances/nearby", "hospitals/nearby"):
        response = client.get(
            f"/api/v1/{path}", params={"incident_id": iid}, headers=auth(ADMIN)
        )
        assert (
            response.status_code == 409
            and response.json()["error_code"] == "LOCATION_REQUIRED"
        )
    response = client.post(
        "/api/v1/ambulances/dispatch", headers=auth(ADMIN), json={"incident_id": iid}
    )
    assert (
        response.status_code == 409
        and response.json()["error_code"] == "LOCATION_REQUIRED"
    )
    assert (
        client.patch(
            incident + "/location",
            headers=auth(USERS["responder"][0]),
            json=current_fix(),
        ).status_code
        == 403
    )
    assert (
        client.patch(
            incident + "/location",
            headers=auth(VICTIM),
            json=current_fix(stamp=datetime.now(UTC) - timedelta(minutes=2)),
        ).json()["error_code"]
        == "GPS_STALE"
    )
    assert (
        client.patch(
            incident + "/location",
            headers=auth(VICTIM),
            json={**current_fix("MANUAL"), "accuracy": 3},
        ).status_code
        == 422
    )

    fix = current_fix("MANUAL")
    updated = verified(
        client.patch(incident + "/location", headers=auth(VICTIM), json=fix)
    )
    assert updated["location_source"] == "MANUAL" and updated["latitude"] == 13.01
    verified(client.patch(incident + "/location", headers=auth(VICTIM), json=fix))
    for _ in range(2):
        nearby = verified(
            client.get(
                "/api/v1/responders/nearby",
                params={"incident_id": iid},
                headers=auth(ADMIN),
            )
        )
        assert nearby["total"] == 5 and all(
            row["exact_location"] is None for row in nearby["items"]
        )
    with db.connect() as conn:
        assert (
            conn.scalar(
                text("SELECT count(*) FROM responder_responses WHERE incident_id=:id"),
                {"id": iid},
            )
            == 5
        )
        assert (
            conn.scalar(
                text("SELECT count(*) FROM incident_locations WHERE incident_id=:id"),
                {"id": iid},
            )
            == 1
        )
    invitation = next(
        row
        for row in verified(
            client.get(
                "/api/v1/responders/me/invitations", headers=auth(USERS["responder"][0])
            )
        )["items"]
        if row["incident_id"] == iid
    )
    path = f"/api/v1/responder-responses/{invitation['response_id']}/accept"
    assert (
        client.post(
            path,
            headers=auth(USERS["responder"][1]),
            json={"safety_checklist_confirmed": True},
        ).status_code
        == 403
    )
    accepted = verified(
        client.post(
            path,
            headers=auth(USERS["responder"][0]),
            json={"safety_checklist_confirmed": True},
        )
    )
    assert accepted["exact_location"]["latitude"] == 13.01
    alerts = verified(client.get(incident + "/alerts", headers=auth(VICTIM)))["items"]
    simulated = [row for row in alerts if row["channel"] == "MOCK_SMS"]
    assert simulated and all(
        row["status"] == "SIMULATED" and row["sent_at"] is None for row in simulated
    )
    assert (
        verified(client.get(incident + "/ai-assessment", headers=auth(VICTIM)))[
            "status"
        ]
        == "FALLBACK"
    )


def test_concurrent_activation_and_replay(running):
    db, _, client = running
    ready_responders(db)
    body = report(
        "concurrent",
        **{k: v for k, v in current_fix().items() if k != "location_source"},
        source="GPS",
    )

    def submit(_):
        return client.post("/api/v1/incidents", headers=auth(VICTIM), json=body)

    with ThreadPoolExecutor(max_workers=2) as pool:
        responses = list(pool.map(submit, range(2)))
    assert sorted(response.status_code for response in responses) == [200, 201]
    incident_ids = {response.json()["data"]["id"] for response in responses}
    assert len(incident_ids) == 1
    response = client.post(
        "/api/v1/incidents",
        headers=auth(VICTIM),
        json={**body, "description": "changed"},
    )
    assert response.status_code == 409
    with db.connect() as conn:
        assert (
            conn.scalar(
                text("SELECT count(*) FROM responder_responses WHERE incident_id=:id"),
                {"id": incident_ids.pop()},
            )
            == 5
        )


def test_websocket_frontend_handshake_and_live_profile_recheck(running):
    db, _, client = running
    incident = verified(
        client.post("/api/v1/incidents", headers=auth(VICTIM), json=report("socket")),
        201,
    )
    iid = incident["id"]
    with client.websocket_connect(
        "/ws/incidents", headers={"Origin": "https://client.example.invalid"}
    ) as ws:
        ws.send_json({"type": "auth", "access_token": token(VICTIM)})
        assert ws.receive_json() == {
            "event": "AUTHENTICATED",
            "data": {"role": "VICTIM"},
        }
        ws.send_json({"type": "subscribe", "incident_id": iid})
        assert ws.receive_json()["data"]["incident_id"] == iid
        ws.send_json({"type": "ping"})
        assert ws.receive_json()["event"] == "pong"
        ws.send_json({"type": "subscribe", "incident_id": str(uuid4())})
        with pytest.raises(WebSocketDisconnect) as exc:
            ws.receive_json()
        assert exc.value.code == 4403
    with client.websocket_connect("/ws/incidents") as ws:
        ws.send_json(
            {
                "type": "auth",
                "access_token": token(USERS["responder"][0]),
                "incident_id": iid,
            }
        )
        with pytest.raises(WebSocketDisconnect) as exc:
            ws.receive_json()
        assert exc.value.code == 4403
    with client.websocket_connect("/ws/incidents") as ws:
        ws.send_json(
            {"type": "auth", "access_token": token(VICTIM), "incident_id": iid}
        )
        assert ws.receive_json()["event"] == "AUTHENTICATED"
        with db.begin() as conn:
            conn.execute(
                text("UPDATE users SET is_active=false WHERE id=:id"), {"id": VICTIM}
            )
        ws.send_json({"type": "ping"})
        with pytest.raises(WebSocketDisconnect) as exc:
            ws.receive_json()
        assert exc.value.code == 4401


def test_hospital_and_admin_transition_permissions(running):
    db, _, client = running
    created = verified(
        client.post(
            "/api/v1/incidents",
            headers=auth(VICTIM),
            json=report(
                "hospital",
                "MANUAL",
                latitude=13.01,
                longitude=80.18,
                recorded_at=datetime.now(UTC).isoformat(),
            ),
        ),
        201,
    )
    iid = created["id"]
    with db.connect() as conn:
        hospitals = conn.execute(
            text("SELECT id, staff_user_id FROM hospitals ORDER BY id LIMIT 3")
        ).all()
    paths = [
        "/api/v1/hospital-prealerts/"
        + verified(
            client.post(
                "/api/v1/hospitals/prealert",
                headers=auth(ADMIN),
                json={"incident_id": iid, "hospital_id": str(hospital.id)},
            ),
            201,
        )["id"]
        + "/status"
        for hospital in hospitals
    ]
    assert (
        client.patch(
            paths[0],
            headers=auth(hospitals[1].staff_user_id),
            json={"status": "ACCEPTED"},
        ).status_code
        == 403
    )
    assert (
        client.patch(
            paths[0],
            headers=auth(hospitals[0].staff_user_id),
            json={"status": "REJECTED", "rejection_reason": "  "},
        ).status_code
        == 422
    )
    assert (
        verified(
            client.patch(
                paths[0],
                headers=auth(hospitals[0].staff_user_id),
                json={"status": "REJECTED", "rejection_reason": "  No beds  "},
            )
        )["rejection_reason"]
        == "No beds"
    )
    verified(
        client.patch(
            paths[1],
            headers=auth(hospitals[1].staff_user_id),
            json={"status": "ACCEPTED"},
        )
    )
    assert (
        client.patch(
            paths[2],
            headers=auth(hospitals[2].staff_user_id),
            json={"status": "ACCEPTED"},
        ).status_code
        == 409
    )
    verified(
        client.patch(
            paths[1],
            headers=auth(hospitals[1].staff_user_id),
            json={"status": "PATIENT_ARRIVED"},
        )
    )
    override = f"/api/v1/admin/incidents/{iid}/status"
    assert (
        client.patch(
            override, headers=auth(VICTIM), json={"status": "RESOLVED"}
        ).status_code
        == 403
    )
    verified(
        client.patch(
            override,
            headers=auth(ADMIN),
            json={"status": "RESOLVED", "reason": "Demo closure"},
        )
    )
    verified(client.patch(override, headers=auth(ADMIN), json={"status": "RESOLVED"}))
    assert (
        client.patch(
            override, headers=auth(ADMIN), json={"status": "ACTIVE"}
        ).status_code
        == 409
    )
    with db.connect() as conn:
        assert (
            conn.scalar(
                text("""
            SELECT count(*) FROM audit_logs WHERE action='ADMIN_INCIDENT_STATUS_OVERRIDE' AND entity_id=:id
        """),
                {"id": iid},
            )
            == 1
        )


def test_nearby_lookup_never_inserts_and_activation_is_idempotent(running):
    db, _, client = running
    incidents = "/api/v1/incidents"
    body = report(
        "countdown-activation",
        "GPS",
        latitude=13.01,
        longitude=80.18,
        recorded_at=datetime.now(UTC).isoformat(),
    )
    body["source"] = "SIMULATED_CRASH"
    pending = verified(client.post(incidents, headers=auth(VICTIM), json=body), 201)
    iid = pending["id"]
    assert pending["status"] == "POSSIBLE_CRASH"
    ready_responders(db)
    route = "/api/v1/responders/nearby"
    for _ in range(2):
        assert (
            verified(
                client.get(route, headers=auth(ADMIN), params={"incident_id": iid})
            )["total"]
            == 0
        )
    for _ in range(2):
        confirmed = verified(
            client.post(f"{incidents}/{iid}/confirm", headers=auth(VICTIM))
        )
        assert confirmed["status"] == "ACTIVE"
    assert (
        verified(client.get(route, headers=auth(ADMIN), params={"incident_id": iid}))[
            "total"
        ]
        == 5
    )
    stale = current_fix(
        stamp=datetime.fromisoformat(body["recorded_at"]) - timedelta(seconds=1)
    )
    response = client.patch(
        f"{incidents}/{iid}/location", headers=auth(VICTIM), json=stale
    )
    assert response.status_code == 409 and response.json()["error_code"] == "GPS_STALE"
