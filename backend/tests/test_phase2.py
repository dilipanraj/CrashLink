"""Phase 2 auth, schema, profile, and emergency-contact tests."""

from datetime import UTC, datetime, timedelta
from uuid import UUID, uuid4

import jwt
import unittest
from fastapi.testclient import TestClient
from pydantic import ValidationError

from app.config import Settings
from app.dependencies import get_current_user, get_db
from app.main import create_app
from app.models import EmergencyContact, User
from app.schemas import CoordinateSchema, DistanceSchema, HospitalAvailabilitySchema, SeverityScoreSchema


SECRET = "phase2-test-secret-with-sufficient-entropy"
ISSUER = "https://phase2-test.supabase.co/auth/v1"
AUDIENCE = "authenticated"
USER_ID = UUID("11111111-1111-4111-8111-111111111111")
CONTACT_ID = UUID("22222222-2222-4222-8222-222222222222")
CREATED_AT = datetime(2026, 12, 19, 12, 0, tzinfo=UTC)


class FakeSession:
    def __init__(self, scalar_value=None, contacts=None):
        self.scalar_value = scalar_value
        self.contacts = contacts or []
        self.added = []
        self.deleted = []
        self.commits = 0

    def scalar(self, _statement):
        return self.scalar_value

    def scalars(self, _statement):
        return type("ScalarResult", (), {"all": lambda _self: self.contacts})()

    def add(self, value):
        self.added.append(value)

    def delete(self, value):
        self.deleted.append(value)

    def commit(self):
        self.commits += 1

    def refresh(self, value):
        if isinstance(value, EmergencyContact):
            if value.id is None:
                value.id = uuid4()
            if value.created_at is None:
                value.created_at = CREATED_AT


def build_user(*, active=True, role="VICTIM"):
    return User(
        id=USER_ID,
        full_name="Fahima Test",
        email="fahima@example.test",
        phone="+911234567890",
        role=role,
        blood_group="O+",
        medical_notes="None",
        preferred_language="en",
        is_active=active,
        created_at=CREATED_AT,
        updated_at=CREATED_AT,
    )


def build_contact(user_id=USER_ID):
    return EmergencyContact(
        id=CONTACT_ID,
        user_id=user_id,
        name="Emergency Contact",
        phone="+919876543210",
        relationship="Sibling",
        is_primary=True,
        created_at=CREATED_AT,
    )


def make_token(**overrides):
    claims = {
        "sub": str(USER_ID),
        "iss": ISSUER,
        "aud": AUDIENCE,
        "exp": datetime.now(UTC) + timedelta(minutes=5),
        "role": "VICTIM",
    }
    claims.update(overrides)
    return jwt.encode(claims, SECRET, algorithm="HS256")


class Phase2ClientTests(unittest.TestCase):
    def setUp(self):
        self.settings = Settings(
            _env_file=None,
            database_url="configured-for-test",
            supabase_jwt_secret=SECRET,
            supabase_issuer=ISSUER,
            supabase_audience=AUDIENCE,
        )

    def client_for_user(self, user, *, db=None):
        session = db or FakeSession(scalar_value=user)
        application = create_app(self.settings)

        def override_db():
            yield session

        application.dependency_overrides[get_db] = override_db
        return TestClient(application), session

    def test_missing_invalid_and_expired_tokens_are_rejected(self):
        user = build_user()
        client, _ = self.client_for_user(user)

        missing = client.get("/api/v1/users/me")
        invalid_token = jwt.encode(
            {
                "sub": str(USER_ID),
                "iss": ISSUER,
                "aud": AUDIENCE,
                "exp": datetime.now(UTC) + timedelta(minutes=5),
            },
            "wrong-signing-secret-with-enough-length-32",
            algorithm="HS256",
        )
        invalid = client.get(
            "/api/v1/users/me",
            headers={"Authorization": f"Bearer {invalid_token}"},
        )
        expired = client.get(
            "/api/v1/users/me",
            headers={"Authorization": f"Bearer {make_token(exp=datetime.now(UTC) - timedelta(seconds=1))}"},
        )

        self.assertEqual(missing.status_code, 401)
        self.assertEqual(missing.json()["error_code"], "MISSING_TOKEN")
        self.assertEqual(invalid.status_code, 401)
        self.assertEqual(invalid.json()["error_code"], "INVALID_TOKEN")
        self.assertEqual(expired.status_code, 401)
        self.assertEqual(expired.json()["error_code"], "INVALID_TOKEN")

    def test_valid_signature_and_database_role_are_used(self):
        user = build_user(role="VICTIM")
        client, _ = self.client_for_user(user)
        response = client.get(
            "/api/v1/users/me",
            headers={"Authorization": f"Bearer {make_token(role='ADMIN')}"},
        )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["data"]["id"], str(USER_ID))
        self.assertEqual(response.json()["data"]["role"], "VICTIM")

    def test_inactive_user_is_rejected(self):
        client, _ = self.client_for_user(build_user(active=False))
        response = client.get(
            "/api/v1/users/me",
            headers={"Authorization": f"Bearer {make_token()}"},
        )

        self.assertEqual(response.status_code, 403)
        self.assertEqual(response.json()["error_code"], "ACCOUNT_INACTIVE")

    def test_profile_patch_is_whitelisted(self):
        user = build_user()
        client, session = self.client_for_user(user)
        response = client.patch(
            "/api/v1/users/me",
            headers={"Authorization": f"Bearer {make_token()}"},
            json={"full_name": "Updated Name", "role": "ADMIN"},
        )

        self.assertEqual(response.status_code, 422)
        self.assertEqual(response.json()["error_code"], "VALIDATION_ERROR")
        self.assertEqual(session.commits, 0)

    def test_contacts_crud_and_ownership(self):
        user = build_user()
        contact = build_contact()
        db = FakeSession(scalar_value=contact, contacts=[contact])
        client, _ = self.client_for_user(user, db=db)
        application = client.app
        application.dependency_overrides[get_current_user] = lambda: user

        listed = client.get("/api/v1/contacts")
        created = client.post(
            "/api/v1/contacts",
            json={
                "name": "New Contact",
                "phone": "+919000000000",
                "relationship": "Parent",
                "is_primary": False,
            },
        )
        updated = client.patch(
            f"/api/v1/contacts/{CONTACT_ID}",
            json={"name": "Updated Contact"},
        )
        deleted = client.delete(f"/api/v1/contacts/{CONTACT_ID}")

        self.assertEqual(listed.status_code, 200)
        self.assertEqual(listed.json()["data"]["items"][0]["user_id"], str(USER_ID))
        self.assertEqual(created.status_code, 201)
        self.assertEqual(updated.status_code, 200)
        self.assertEqual(updated.json()["data"]["name"], "Updated Contact")
        self.assertEqual(deleted.status_code, 200)
        self.assertEqual(len(db.deleted), 1)
        self.assertEqual(db.commits, 3)

        db.scalar_value = None
        not_owned = client.patch(
            f"/api/v1/contacts/{uuid4()}",
            json={"name": "Should Not Update"},
        )
        self.assertEqual(not_owned.status_code, 404)
        self.assertEqual(not_owned.json()["error_code"], "CONTACT_NOT_FOUND")


class SchemaConstraintTests(unittest.TestCase):
    def test_shared_constraints(self):
        with self.assertRaises(ValidationError):
            CoordinateSchema(latitude=90.1, longitude=0)
        with self.assertRaises(ValidationError):
            CoordinateSchema(latitude=0, longitude=-180.1, accuracy=0)
        with self.assertRaises(ValidationError):
            CoordinateSchema(latitude=0, longitude=0, accuracy=-1)
        with self.assertRaises(ValidationError):
            HospitalAvailabilitySchema(emergency_beds_available=-1, icu_beds_available=0)
        with self.assertRaises(ValidationError):
            DistanceSchema(distance_km=-0.1)
        with self.assertRaises(ValidationError):
            SeverityScoreSchema(severity_score=101)

