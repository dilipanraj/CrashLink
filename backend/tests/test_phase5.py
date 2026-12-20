"""Phase 5 real-time privacy and admin authorization tests."""

from datetime import UTC, datetime
from uuid import UUID, uuid4

import unittest
from unittest.mock import AsyncMock, patch

from fastapi.testclient import TestClient

from app.config import Settings
from app.main import create_app
from app.models import Incident, Responder, User
from app.routes.websocket import ConnectionManager
from app.services.admin_service import AdminForbiddenError, override_incident_status, require_admin, verify_responder
from app.schemas.enums import IncidentStatus, ResponderVerificationStatus
from app.utils.security import AuthenticationError


ADMIN_ID = UUID("11111111-1111-4111-8111-111111111111")
VICTIM_ID = UUID("22222222-2222-4222-8222-222222222222")
RESPONDER_USER_ID = UUID("33333333-3333-4333-8333-333333333333")
RESPONDER_ID = UUID("44444444-4444-4444-8444-444444444444")
INCIDENT_ID = UUID("55555555-5555-4555-8555-555555555555")
NOW = datetime(2026, 12, 19, 12, 0, tzinfo=UTC)


class FakeResult:
    def __init__(self, values):
        self.values = values

    def all(self):
        return self.values


class FakeSession:
    def __init__(self, *, scalar_values=None, scalars_values=None):
        self.scalar_values = list(scalar_values or [])
        self.scalars_values = list(scalars_values or [])
        self.added = []
        self.commits = 0

    def scalar(self, _statement):
        return self.scalar_values.pop(0) if self.scalar_values else None

    def scalars(self, _statement):
        return FakeResult(self.scalars_values.pop(0) if self.scalars_values else [])

    def add(self, value):
        self.added.append(value)

    def commit(self):
        self.commits += 1

    def rollback(self):
        return None


def make_user(user_id=VICTIM_ID, role="VICTIM"):
    return User(
        id=user_id,
        full_name="Test User",
        email=f"{user_id}@test.local",
        role=role,
        is_active=True,
        created_at=NOW,
        updated_at=NOW,
    )


def make_incident(status="ACTIVE"):
    return Incident(
        id=INCIDENT_ID,
        incident_code="CL-2026-PHASE50001",
        reported_by=VICTIM_ID,
        victim_user_id=VICTIM_ID,
        incident_type="ROAD_ACCIDENT",
        source="MANUAL_SOS",
        latitude=13.01,
        longitude=80.18,
        severity_score=60,
        severity_level="HIGH",
        severity_reasons=["credible SOS"],
        status=status,
        demo_mode=True,
        is_synthetic=False,
        location_source="GPS",
        location_recorded_at=NOW,
        idempotency_key="phase5-key",
        detected_at=NOW,
        created_at=NOW,
        updated_at=NOW,
    )


class ConnectionManagerTests(unittest.IsolatedAsyncioTestCase):
    async def test_responder_receives_incident_event_without_exact_coordinates(self):
        manager = ConnectionManager()
        responder_send = AsyncMock()
        unrelated_send = AsyncMock()
        manager.subscribe(str(INCIDENT_ID), "RESPONDER", responder_send, user_id=str(RESPONDER_USER_ID))
        manager.subscribe(str(uuid4()), "RESPONDER", unrelated_send, user_id=str(RESPONDER_USER_ID))

        await manager.publish(
            {
                "event": "VICTIM_LOCATION_UPDATED",
                "incident_id": str(INCIDENT_ID),
                "data": {
                    "location": {"latitude": 13.01, "longitude": 80.18},
                    "latitude": 13.01,
                    "longitude": 80.18,
                },
            }
        )

        payload = responder_send.await_args.args[0]
        self.assertEqual(payload["data"]["location"], {"blurred": True, "radius_m": 200})
        self.assertNotIn("latitude", payload["data"])
        self.assertNotIn("longitude", payload["data"])
        unrelated_send.assert_not_awaited()

    async def test_responder_exact_location_unlocks_only_after_acceptance_event(self):
        manager = ConnectionManager()
        send = AsyncMock()
        manager.subscribe(
            str(INCIDENT_ID),
            "RESPONDER",
            send,
            user_id=str(RESPONDER_USER_ID),
            exact_location_allowed=False,
        )

        accepted = {
            "event": "RESPONDER_ACCEPTED",
            "incident_id": str(INCIDENT_ID),
            "data": {"responder_user_id": str(RESPONDER_USER_ID)},
        }
        await manager.publish(accepted)
        await manager.publish(
            {
                "event": "AMBULANCE_STATUS_UPDATED",
                "incident_id": str(INCIDENT_ID),
                "data": {"incident_location": {"latitude": 13.01, "longitude": 80.18}},
            }
        )

        payload = send.await_args_list[-1].args[0]
        self.assertEqual(payload["data"]["incident_location"]["latitude"], 13.01)
        self.assertEqual(payload["data"]["incident_location"]["longitude"], 80.18)


class WebSocketAuthTests(unittest.TestCase):
    def setUp(self):
        self.app = create_app(Settings(_env_file=None, database_url="configured-for-test"))
        self.client = TestClient(self.app)

    def test_first_message_authenticates_and_authorizes_incident(self):
        user = make_user()
        incident = make_incident()

        def db_dependency():
            yield FakeSession(scalar_values=[user, incident])

        with (
            patch("app.routes.websocket.verify_supabase_jwt", return_value={"sub": str(user.id)}),
            patch("app.routes.websocket.get_db", db_dependency),
        ):
            with self.client.websocket_connect("/ws/incidents") as websocket:
                websocket.send_json(
                    {"type": "auth", "access_token": "synthetic-token", "incident_id": str(INCIDENT_ID)}
                )
                acknowledged = websocket.receive_json()
                self.assertEqual(acknowledged["event"], "AUTHENTICATED")
                self.assertEqual(acknowledged["data"]["incident_id"], str(INCIDENT_ID))

    def test_invalid_token_is_rejected_before_subscription(self):
        with patch(
            "app.routes.websocket.verify_supabase_jwt",
            side_effect=AuthenticationError("invalid"),
        ):
            with self.client.websocket_connect("/ws/incidents") as websocket:
                websocket.send_json({"type": "auth", "access_token": "bad-token", "incident_id": str(INCIDENT_ID)})
                with self.assertRaises(Exception):
                    websocket.receive_json()


class AdminAccessTests(unittest.TestCase):
    def test_non_admin_is_rejected_by_service_guard(self):
        with self.assertRaises(AdminForbiddenError):
            require_admin(make_user(role="VICTIM"))

    def test_admin_verification_change_is_audited_and_non_verified_is_disabled(self):
        admin = make_user(ADMIN_ID, "ADMIN")
        responder = Responder(
            id=RESPONDER_ID,
            user_id=RESPONDER_USER_ID,
            skills=["FIRST_AID"],
            verification_status="DEMO_VERIFIED",
            is_available=True,
            latitude=13.01,
            longitude=80.18,
            location_updated_at=NOW,
        )
        db = FakeSession(scalar_values=[responder])
        result = verify_responder(
            db,
            admin,
            RESPONDER_ID,
            ResponderVerificationStatus.REJECTED,
            now=NOW,
        )
        self.assertEqual(result["verification_status"], "REJECTED")
        self.assertFalse(responder.is_available)
        self.assertIsNone(responder.latitude)
        self.assertEqual(db.commits, 1)
        self.assertTrue(any(getattr(row, "action", None) == "RESPONDER_VERIFICATION_UPDATED" for row in db.added))

    def test_admin_override_closes_incident_and_writes_audit(self):
        admin = make_user(ADMIN_ID, "ADMIN")
        incident = make_incident()
        db = FakeSession(scalar_values=[incident], scalars_values=[[], []])
        result = override_incident_status(
            db,
            admin,
            INCIDENT_ID,
            IncidentStatus.CANCELLED,
            reason="Demo operator close",
            now=NOW,
        )
        self.assertEqual(result.status.value, "CANCELLED")
        self.assertTrue(any(getattr(row, "action", None) == "ADMIN_INCIDENT_STATUS_OVERRIDE" for row in db.added))


if __name__ == "__main__":
    unittest.main()
