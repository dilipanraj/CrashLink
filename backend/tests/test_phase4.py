"""Phase 4 responder privacy, escalation, hospital matching, and prealert tests."""

from datetime import UTC, datetime, timedelta
from uuid import UUID, uuid4

import unittest

from app.models import Hospital, HospitalAvailability, HospitalPrealert, Incident, Responder, ResponderResponse, User
from app.schemas.enums import HospitalPrealertStatus
from app.services.hospital_service import create_prealert, match_hospitals, update_prealert_status
from app.services.responder_service import (
    ResponderConflictError,
    accept_invitation,
    match_responders,
    response_to_view,
)
from app.utils.geo import blur_location, haversine_km


OWNER_ID = UUID("11111111-1111-4111-8111-111111111111")
RESPONDER_USER_ID = UUID("22222222-2222-4222-8222-222222222222")
RESPONDER_ID = UUID("33333333-3333-4333-8333-333333333333")
INCIDENT_ID = UUID("44444444-4444-4444-8444-444444444444")
HOSPITAL_ID = UUID("55555555-5555-4555-8555-555555555555")
HOSPITAL_STAFF_ID = UUID("66666666-6666-4666-8666-666666666666")
PREALERT_ID = UUID("77777777-7777-4777-8777-777777777777")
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
        values = self.scalars_values.pop(0) if self.scalars_values else []
        return FakeResult(values)

    def add(self, value):
        self.added.append(value)

    def commit(self):
        self.commits += 1

    def rollback(self):
        return None


def make_incident(*, status="ACTIVE"):
    return Incident(
        id=INCIDENT_ID,
        incident_code="CL-2026-PHASE40001",
        reported_by=OWNER_ID,
        victim_user_id=OWNER_ID,
        incident_type="ROAD_ACCIDENT",
        source="MANUAL_SOS",
        latitude=13.0000,
        longitude=80.0000,
        gps_accuracy=8,
        description="Observed collision",
        reported_victim_count=1,
        severity_score=70,
        severity_level="HIGH",
        severity_reasons=["credible SOS"],
        status=status,
        demo_mode=True,
        is_synthetic=False,
        location_source="GPS",
        location_recorded_at=NOW,
        idempotency_key="phase4-incident",
        detected_at=NOW,
        created_at=NOW,
        updated_at=NOW,
    )


def make_responder(*, latitude=13.0180):
    return Responder(
        id=RESPONDER_ID,
        user_id=RESPONDER_USER_ID,
        skills=["FIRST_AID"],
        verification_status="DEMO_VERIFIED",
        is_available=True,
        latitude=latitude,
        longitude=80.0000,
        location_updated_at=NOW,
    )


def make_hospital(*, accepting=True, beds=4, updated_at=NOW, active=True, demo=True):
    hospital = Hospital(
        id=HOSPITAL_ID,
        staff_user_id=HOSPITAL_STAFF_ID,
        name="Demo Trauma Hospital",
        address="Demo Road",
        phone="0000000000",
        latitude=13.01,
        longitude=80.01,
        capabilities=["EMERGENCY_DEPARTMENT", "TRAUMA_CARE"],
        is_active=active,
        demo_mode=demo,
    )
    availability = HospitalAvailability(
        id=uuid4(),
        hospital_id=HOSPITAL_ID,
        emergency_beds_available=beds,
        icu_beds_available=2,
        trauma_team_available=True,
        ct_scan_available=True,
        blood_bank_available=True,
        accepting_patients=accepting,
        updated_at=updated_at,
    )
    hospital.availability = availability
    return hospital, availability


class GeoAndResponderTests(unittest.TestCase):
    def test_blur_is_deterministic_and_does_not_equal_exact_pin(self):
        first = blur_location(13.0000, 80.0000)
        second = blur_location(13.0000, 80.0000)

        self.assertEqual(first, second)
        self.assertEqual(first["radius_m"], 200)
        self.assertNotEqual((first["latitude"], first["longitude"]), (13.0000, 80.0000))

        response = ResponderResponse(
            id=uuid4(),
            incident_id=INCIDENT_ID,
            responder_id=RESPONDER_ID,
            status="INVITED",
        )
        view = response_to_view(response, make_incident())
        self.assertIsNone(view.exact_location)
        self.assertEqual(view.location.radius_m, 200)
        self.assertEqual(set(view.model_dump()), {"response_id", "incident_id", "incident_type", "urgency_level", "location", "exact_location", "status", "assigned_role"})

    def test_accept_requires_safety_checklist_and_then_reveals_exact_location(self):
        responder_user = User(id=RESPONDER_USER_ID, full_name="Responder", email="r@test", role="RESPONDER", is_active=True)
        responder = make_responder(latitude=13.001)
        incident = make_incident()
        response = ResponderResponse(
            id=uuid4(),
            incident_id=INCIDENT_ID,
            responder_id=RESPONDER_ID,
            status="INVITED",
        )
        with self.assertRaises(ResponderConflictError):
            accept_invitation(
                FakeSession(), responder_user, response.id, now=NOW, safety_checklist_confirmed=False
            )

        db = FakeSession(scalar_values=[response, responder, incident])
        accepted = accept_invitation(
            db,
            responder_user,
            response.id,
            now=NOW,
            safety_checklist_confirmed=True,
        )
        self.assertEqual(response.status, "ACCEPTED")
        self.assertEqual(response.assigned_role, "TRAINED_FIRST_AID_SUPPORT")
        self.assertIsNotNone(accepted.exact_location)
        self.assertEqual(accepted.exact_location.latitude, incident.latitude)

    def test_matching_expands_from_one_to_three_kilometres(self):
        incident = make_incident()
        responder = make_responder(latitude=13.018)
        distance = haversine_km(incident.latitude, incident.longitude, responder.latitude, responder.longitude)
        self.assertGreater(distance, 1)
        self.assertLess(distance, 3)

        initial = match_responders(
            FakeSession(scalars_values=[[responder]]),
            incident,
            radius_km=1,
            stale_seconds=60,
            now=NOW,
        )
        escalated = match_responders(
            FakeSession(scalars_values=[[responder]]),
            incident,
            radius_km=3,
            stale_seconds=60,
            now=NOW,
        )
        self.assertEqual(initial, [])
        self.assertEqual(len(escalated), 1)


class HospitalWorkflowTests(unittest.TestCase):
    def test_hospital_matching_requires_fresh_capacity_and_acceptance(self):
        good, _ = make_hospital()
        stale, _ = make_hospital(updated_at=NOW - timedelta(seconds=61))
        stale.id = uuid4()
        stale.availability.hospital_id = stale.id
        unavailable, _ = make_hospital(accepting=False)
        unavailable.id = uuid4()
        unavailable.availability.hospital_id = unavailable.id

        page = match_hospitals(
            FakeSession(scalars_values=[[good, stale, unavailable]]),
            make_incident(),
            stale_seconds=60,
            now=NOW,
            required_capabilities={"TRAUMA_CARE"},
        )
        self.assertEqual(page.total, 1)
        self.assertEqual(page.items[0].id, str(good.id))
        self.assertGreaterEqual(page.items[0].distance_km, 0)
        self.assertTrue(page.items[0].match_reasons)

    def test_prealert_transitions_pending_accepted_arrived_and_reject_requires_reason(self):
        owner = User(id=OWNER_ID, full_name="Owner", email="owner@test", role="VICTIM", is_active=True)
        hospital_staff = User(id=HOSPITAL_STAFF_ID, full_name="Staff", email="staff@test", role="HOSPITAL_STAFF", is_active=True)
        hospital, _availability = make_hospital()
        incident = make_incident()

        create_db = FakeSession(scalar_values=[incident, hospital, None])
        created = create_prealert(
            create_db,
            owner,
            incident_id=INCIDENT_ID,
            hospital_id=HOSPITAL_ID,
            now=NOW,
        )
        self.assertEqual(created.status.value, "PENDING")
        prealert = next(row for row in create_db.added if isinstance(row, HospitalPrealert))

        accepted_db = FakeSession(scalar_values=[hospital, _availability, prealert])
        accepted = update_prealert_status(
            accepted_db,
            hospital_staff,
            prealert_id=prealert.id,
            target=HospitalPrealertStatus.ACCEPTED,
            rejection_reason=None,
            now=NOW,
        )
        self.assertEqual(accepted.status.value, "ACCEPTED")

        arrived_db = FakeSession(scalar_values=[hospital, _availability, prealert])
        arrived = update_prealert_status(
            arrived_db,
            hospital_staff,
            prealert_id=prealert.id,
            target=HospitalPrealertStatus.PATIENT_ARRIVED,
            rejection_reason=None,
            now=NOW,
        )
        self.assertEqual(arrived.status.value, "PATIENT_ARRIVED")

        rejected_prealert = HospitalPrealert(
            id=uuid4(),
            incident_id=INCIDENT_ID,
            hospital_id=HOSPITAL_ID,
            status="PENDING",
            emergency_summary="summary",
            created_at=NOW,
            updated_at=NOW,
        )
        rejecting_db = FakeSession(scalar_values=[hospital, _availability, rejected_prealert])
        with self.assertRaises(Exception):
            update_prealert_status(
                rejecting_db,
                hospital_staff,
                prealert_id=rejected_prealert.id,
                target=HospitalPrealertStatus.REJECTED,
                rejection_reason=None,
                now=NOW,
            )


if __name__ == "__main__":
    unittest.main()
