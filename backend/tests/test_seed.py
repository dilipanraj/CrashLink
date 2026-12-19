import json
import os
import tempfile
import unittest
from collections import Counter
from pathlib import Path
from unittest.mock import Mock
from uuid import uuid4

from sqlalchemy.engine import URL

from app.utils.demo_data import ACCOUNTS, build, stable
from app.utils.seed_demo import HOST, PROJECT, SeedError, guard, provision


class SeedTests(unittest.TestCase):
    def setUp(self):
        self.ids = {email: stable(email) for email in ACCOUNTS}
        self.data = build(self.ids)

    def test_reproducible(self):
        self.assertEqual(self.data, build(self.ids))
        self.assertEqual(Counter(ACCOUNTS.values()), {
            "ADMIN": 1, "VICTIM": 2, "RESPONDER": 5,
            "AMBULANCE_DRIVER": 3, "HOSPITAL_STAFF": 4})
        self.assertEqual(sum(map(len, self.data.values())), 1385)
        for rows in self.data.values():
            self.assertEqual(len(rows), len({r["id"] for r in rows}))
        self.assertEqual(len({r["location_name"] for r in self.data["incidents"]}), 8)
        self.assertEqual(len({r["idempotency_key"] for r in self.data["incidents"]}), 150)

    def test_history(self):
        incidents = self.data["incidents"]
        events = self.data["incident_events"]
        dispatches = self.data["ambulance_dispatches"]
        self.assertEqual(len(events), 1050)
        for i, (incident, dispatch) in enumerate(zip(incidents, dispatches, strict=True)):
            self.assertTrue(incident["is_synthetic"] and incident["demo_mode"])
            self.assertEqual(incident["status"], "RESOLVED")
            self.assertEqual(incident["id"], dispatch["incident_id"])
            times = [incident["confirmed_at"]] + [dispatch[k] for k in (
                "assigned_at", "accepted_at", "arrived_at", "patient_picked_up_at", "completed_at"
            )] + [incident["resolved_at"]]
            self.assertEqual(times, sorted(set(times)))
            timeline = events[7*i:7*i+7]
            self.assertEqual([e["created_at"] for e in timeline], times)
            self.assertTrue(all(e["incident_id"] == incident["id"] for e in timeline))

    def test_guard(self):
        url = URL.create("postgresql", "crashlink_runtime." + PROJECT,
                         host="test.pooler.supabase.com", port=5432,
                         database="postgres", query={"sslmode": "require"})
        cfg = dict(APP_ENV="development", DEMO_MODE="true", MOCK_SMS_ENABLED="true",
                   SUPABASE_URL="https://" + HOST)
        guard(url, cfg)
        for name in cfg:
            with self.assertRaises(SeedError):
                guard(url, {**cfg, name: ""})
        with self.assertRaises(SeedError):
            guard(url.set(username="postgres"), cfg)

    def test_seed_vault_permissions(self):
        with tempfile.TemporaryDirectory() as tmp:
            vault = Path(tmp) / "credentials"
            request = Mock(side_effect=[{"users": []}, TimeoutError()])
            if os.name == "nt":
                # Windows writable-file bits do not describe the ACL. The production
                # guard must refuse an unverifiable vault before provisioning users.
                with self.assertRaisesRegex(SeedError, "owner-only"):
                    provision(request, vault)
                request.assert_called_once()
            else:
                with self.assertRaises(TimeoutError):
                    provision(request, vault)
                self.assertEqual(vault.stat().st_mode & 0o777, 0o600)

    def test_auth_retry_and_collision(self):
        users = []
        def fake(path, payload=None):
            if payload is None:
                return {"users": users}
            if len(users) == 3 and not recovered:
                raise TimeoutError
            users.append({**payload, "id": str(uuid4())})
            return users[-1]

        with tempfile.TemporaryDirectory() as tmp:
            vault = Path(tmp) / "credentials"
            if os.name == "nt":
                # Do not delegate stat() to a nonexistent file. The separate
                # permission test exercises the real filesystem guard.
                vault = Mock(spec_set=Path)
                vault.is_symlink.return_value = False
                vault.exists.return_value = True
                vault.stat.return_value = Mock(st_mode=0o600)
                vault.read_text.return_value = json.dumps(dict.fromkeys(ACCOUNTS, "fixture"))
            recovered = False
            with self.assertRaises(TimeoutError):
                provision(fake, vault)
            recovered = True
            identities = provision(fake, vault)
            self.assertEqual(identities, provision(fake, vault))
            self.assertEqual(len(users), 15)
            self.assertEqual({r["id"] for r in build(identities)["users"]}, set(identities.values()))
            users[0]["app_metadata"] = {}
            with self.assertRaises(SeedError):
                provision(fake, vault)
