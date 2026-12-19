"""Phase 3 deterministic incident, GPS, lifecycle, and alert tests."""

from datetime import UTC, datetime, timedelta
from uuid import UUID, uuid4

import unittest
from unittest.mock import AsyncMock, patch
from pydantic import ValidationError
from fastapi.testclient import TestClient

from app.config import Settings
from app.dependencies import get_current_user, get_db
from app.main import create_app
from app.models import Incident, IncidentEvent, User
from app.schemas import IncidentCreate, IncidentLocationUpdate
from app.services.alert_service import create_alert
from app.services.incident_service import (
    IncidentConflictError,
    StaleGPSUpdateError,
    cancel_incident,
    confirm_incident,
    create_incident,
    list_timeline,
    resolve_incident,
    update_incident_location,
)
from app.services.severity_engine import assess_severity


OWNER_ID = UUID("33333333-3333-4333-8333-333333333333")
OTHER_ID = UUID("44444444-4444-4444-8444-444444444444")
INCIDENT_ID = UUID("55555555-5555-4555-8555-555555555555")
CREATED_AT = datetime(2026, 12, 19, 12, 0, tzinfo=UTC)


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
        self.info = {}

    def scalar(self, _statement):
        return self.scalar_values.pop(0) if self.scalar_values else None

    def scalars(self, _statement):
        values = self.scalars_values.pop(0) if self.scalars_values else []
        return FakeResult(values)

    def add(self, value):
        self.added.append(value)

    def flush(self):
        return None

    def commit(self):
        self.commits += 1

    def rollback(self):
        return None


def owner(*, role="VICTIM"):
    return User(id=OWNER_ID, full_name="Owner", email="owner@test", role=role, is_active=True)


def incident(*, status="POSSIBLE_CRASH", reported_by=OWNER_ID):
    return Incident(
        id=INCIDENT_ID,
        incident_code="CL-2026-TEST0001",
        reported_by=reported_by,
        victim_user_id=reported_by,
        incident_type="ROAD_ACCIDENT",
        source="SIMULATED_CRASH",
        latitude=13.01,
        longitude=80.185,
        gps_accuracy=12,
        severity_score=0,
        severity_level="UNKNOWN",
        severity_reasons=["test"],
        status=status,
        demo_mode=True,
        is_synthetic=False,
        idempotency_key="phase3-key",
        detected_at=CREATED_AT,
        created_at=CREATED_AT,
        updated_at=CREATED_AT,
    )


def create_payload(source="MANUAL_SOS", key="sos-key"):
    return IncidentCreate(
        incident_type="ROAD_ACCIDENT",
        source=source,
        latitude=13.01,
        longitude=80.185,
        gps_accuracy=12,
        description="vehicle collision with smoke",
        reported_victim_count=1,
        demo_mode=False,
        idempotency_key=key,
    )


class SeverityTests(unittest.TestCase):
    def test_missing_evidence_is_unknown_but_sos_remains_actionable(self):
        result = assess_severity(source="MANUAL_SOS")

        self.assertEqual(result.score, 0)
        self.assertEqual(result.level.value, "UNKNOWN")
        self.assertTrue(any("actionable" in reason for reason in result.reasons))

    def test_observations_produce_bounded_explicit_score(self):
        result = assess_severity(
            source="MANUAL_SOS",
            description="rollover, trapped person, fire and smoke",
            reported_victim_count=3,
        )

        self.assertGreaterEqual(result.score, 80)
        self.assertEqual(result.level.value, "CRITICAL")
        self.assertGreaterEqual(len(result.reasons), 4)
        self.assertLessEqual(result.score, 100)


class IncidentLifecycleTests(unittest.TestCase):
    def test_manual_sos_is_active_and_forces_demo_mode(self):
        db = FakeSession(scalar_values=[None, None], scalars_values=[[]])
        result = create_incident(db, owner=owner(), payload=create_payload(), now=CREATED_AT)

        self.assertTrue(result.created)
        self.assertEqual(result.incident.status, "ACTIVE")
        self.assertTrue(result.incident.demo_mode)
        self.assertEqual(result.incident.confirmed_at, CREATED_AT)
        self.assertTrue(any(isinstance(row, IncidentEvent) for row in db.added))
        self.assertTrue(any(getattr(row, "channel", None) == "IN_APP" for row in db.added))

    def test_witness_is_active_and_simulated_crash_waits_for_confirmation(self):
        witness_db = FakeSession(scalar_values=[None, None], scalars_values=[[]])
        witness = create_incident(
            witness_db,
            owner=owner(),
            payload=create_payload(source="WITNESS_REPORT", key="witness-key"),
            now=CREATED_AT,
        )
        self.assertEqual(witness.incident.status, "ACTIVE")

        simulated_db = FakeSession(scalar_values=[None], scalars_values=[])
        simulated = create_incident(
            simulated_db,
            owner=owner(),
            payload=create_payload(source="SIMULATED_CRASH", key="simulated-key"),
            now=CREATED_AT,
        )
        self.assertEqual(simulated.incident.status, "POSSIBLE_CRASH")
        self.assertIsNone(simulated.incident.confirmed_at)
        self.assertFalse(any(getattr(row, "channel", None) for row in simulated_db.added))

    def test_simulated_confirm_cancel_resolve_and_repeat_cancel(self):
        possible = incident()
        confirm_db = FakeSession(scalar_values=[possible, None], scalars_values=[[]])
        confirmed = confirm_incident(confirm_db, user=owner(), incident_id=INCIDENT_ID, now=CREATED_AT)
        self.assertTrue(confirmed.changed)
        self.assertEqual(possible.status, "ACTIVE")

        cancel_db = FakeSession(scalar_values=[possible], scalars_values=[[], []])
        cancelled = cancel_incident(cancel_db, user=owner(), incident_id=INCIDENT_ID, now=CREATED_AT)
        self.assertTrue(cancelled.changed)
        self.assertEqual(possible.status, "CANCELLED")
        self.assertTrue(any(row.event_type == "INCIDENT_CANCELLED" for row in cancel_db.added if isinstance(row, IncidentEvent)))

        repeat_db = FakeSession(scalar_values=[possible])
        repeated = cancel_incident(repeat_db, user=owner(), incident_id=INCIDENT_ID, now=CREATED_AT)
        self.assertFalse(repeated.changed)
        self.assertEqual(repeat_db.commits, 0)

        active = incident(status="ACTIVE")
        resolve_db = FakeSession(scalar_values=[active], scalars_values=[[], []])
        resolved = resolve_incident(resolve_db, user=owner(), incident_id=INCIDENT_ID, now=CREATED_AT)
        self.assertTrue(resolved.changed)
        self.assertEqual(active.status, "RESOLVED")
        self.assertEqual(active.resolved_at, CREATED_AT)

    def test_idempotency_returns_same_owner_and_rejects_other_owner(self):
        existing = incident(status="ACTIVE")
        same_db = FakeSession(scalar_values=[existing])
        same = create_incident(same_db, owner=owner(), payload=create_payload(), now=CREATED_AT)
        self.assertFalse(same.created)
        self.assertIs(same.incident, existing)

        other_db = FakeSession(scalar_values=[existing])
        with self.assertRaises(IncidentConflictError):
            create_incident(other_db, owner=User(id=OTHER_ID, role="VICTIM"), payload=create_payload(), now=CREATED_AT)

    def test_gps_bounds_and_staleness(self):
        with self.assertRaises(ValidationError):
            IncidentLocationUpdate(latitude=91, longitude=80)
        with self.assertRaises(ValidationError):
            IncidentLocationUpdate(latitude=13, longitude=80, accuracy=-1)

        current = incident(status="ACTIVE")
        stale_db = FakeSession(scalar_values=[current])
        with self.assertRaises(StaleGPSUpdateError):
            update_incident_location(
                stale_db,
                user=owner(),
                incident_id=INCIDENT_ID,
                payload=IncidentLocationUpdate(
                    latitude=13.02,
                    longitude=80.19,
                    recorded_at=CREATED_AT - timedelta(seconds=61),
                ),
                gps_stale_seconds=60,
                now=CREATED_AT,
            )

        fresh_db = FakeSession(scalar_values=[current])
        result = update_incident_location(
            fresh_db,
            user=owner(),
            incident_id=INCIDENT_ID,
            payload=IncidentLocationUpdate(
                latitude=13.02,
                longitude=80.19,
                accuracy=4,
                recorded_at=CREATED_AT,
            ),
            gps_stale_seconds=60,
            now=CREATED_AT,
        )
        self.assertTrue(result.changed)
        self.assertEqual(current.latitude, 13.02)
        self.assertEqual(current.longitude, 80.19)

    def test_timeline_is_ordered_and_authorized_by_service(self):
        current = incident(status="ACTIVE")
        events = [
            IncidentEvent(
                id=uuid4(), incident_id=INCIDENT_ID, actor_user_id=OWNER_ID,
                event_type="INCIDENT_CREATED", message="created", metadata={}, created_at=CREATED_AT,
            )
        ]
        db = FakeSession(scalar_values=[current], scalars_values=[events])
        timeline = list_timeline(db, user=owner(), incident_id=INCIDENT_ID)
        self.assertEqual(len(timeline), 1)
        self.assertEqual(timeline[0].event_type, "INCIDENT_CREATED")


class AlertTests(unittest.TestCase):
    def test_alert_deduplication_and_mock_sms_status(self):
        current = incident(status="ACTIVE")
        db = FakeSession(scalar_values=[None, None])
        first = create_alert(
            db,
            incident=current,
            channel="MOCK_SMS",
            alert_type="EMERGENCY_CONTACT",
            message="simulated",
            recipient_user_id=OWNER_ID,
            recipient_address="DEMO-ONLY-01",
            now=CREATED_AT,
        )
        db.scalar_values = [first]
        second = create_alert(
            db,
            incident=current,
            channel="MOCK_SMS",
            alert_type="EMERGENCY_CONTACT",
            message="simulated",
            recipient_user_id=OWNER_ID,
            recipient_address="DEMO-ONLY-01",
            now=CREATED_AT,
        )

        self.assertIs(first, second)
        self.assertEqual(first.status, "SIMULATED")
        self.assertEqual(len(db.added), 1)
        self.assertEqual(first.deduplication_key, second.deduplication_key)


class IncidentRouteTests(unittest.TestCase):
    def setUp(self):
        self.settings = Settings(_env_file=None, database_url="configured-for-test")

    def build_client(self, db):
        application = create_app(self.settings)
        application.dependency_overrides[get_current_user] = lambda: owner()

        def override_db():
            yield db

        application.dependency_overrides[get_db] = override_db
        return TestClient(application)

    def test_incident_routes_cover_sos_and_idempotent_cancel(self):
        db = FakeSession(scalar_values=[None, None], scalars_values=[[]])
        client = self.build_client(db)
        payload = {
            "incident_type": "ROAD_ACCIDENT",
            "source": "MANUAL_SOS",
            "latitude": 13.01,
            "longitude": 80.185,
            "gps_accuracy": 10,
            "idempotency_key": "route-sos-key",
        }

        with patch("app.routes.incidents.run_assessment", new_callable=AsyncMock) as worker:
            created = client.post("/api/v1/incidents", json=payload)
        self.assertEqual(created.status_code, 201)
        self.assertEqual(created.json()["data"]["status"], "ACTIVE")
        created_incident = next(row for row in db.added if isinstance(row, Incident))
        worker.assert_awaited_once()
        self.assertEqual(worker.await_args.args[:2], (created_incident.id, created_incident.reported_by))
        self.assertEqual(db.commits, 1)

        db.scalar_values = [created_incident, None]
        db.scalars_values = [[]]
        confirmed = client.post(f"/api/v1/incidents/{created_incident.id}/confirm")
        self.assertEqual(confirmed.status_code, 200)
        self.assertEqual(confirmed.json()["message"], "Incident already active")

        db.scalar_values = [created_incident, created_incident]
        db.scalars_values = [[], []]
        cancelled = client.post(f"/api/v1/incidents/{created_incident.id}/cancel")
        repeated = client.post(f"/api/v1/incidents/{created_incident.id}/cancel")
        self.assertEqual(cancelled.status_code, 200)
        self.assertEqual(repeated.status_code, 200)
        self.assertEqual(repeated.json()["message"], "Incident already cancelled")


