"""Offline tests for Fahima's Phase 1 application foundation."""

import os
import unittest
from unittest.mock import patch

from fastapi.testclient import TestClient

from app.config import Settings
from app.main import create_app


class ConfigurationTests(unittest.TestCase):
    def test_settings_read_environment_and_build_cors_allowlist(self):
        with patch.dict(
            os.environ,
            {
                "DATABASE_URL": "postgresql://runtime@example.test/db",
                "FRONTEND_URL": "https://frontend.example.test/",
                "CORS_ORIGINS": "https://admin.example.test, https://frontend.example.test",
                "DEMO_MODE": "false",
                "GPS_STALE_SECONDS": "90",
                "SUPABASE_JWKS_URL": "https://auth.example.test/jwks.json",
            },
            clear=False,
        ):
            settings = Settings(_env_file=None)

        self.assertEqual(settings.database_url, "postgresql://runtime@example.test/db")
        self.assertFalse(settings.demo_mode)
        self.assertEqual(settings.gps_stale_seconds, 90)
        self.assertEqual(
            settings.cors_origins_list,
            ["https://admin.example.test", "https://frontend.example.test"],
        )
        self.assertEqual(settings.supabase_jwks_endpoint, "https://auth.example.test/jwks.json")


class ApplicationFoundationTests(unittest.TestCase):
    def setUp(self):
        self.settings = Settings(_env_file=None, database_url="configured-for-test")

    def test_health_success_is_safe_and_enveloped(self):
        application = create_app(self.settings)
        with patch("app.main._database_ready", return_value=True):
            response = TestClient(application).get("/api/v1/health")

        self.assertEqual(response.status_code, 200)
        body = response.json()
        self.assertEqual(body["success"], True)
        self.assertEqual(body["data"]["database"], "ready")
        self.assertNotIn("DATABASE_URL", response.text)

    def test_health_not_ready_is_safe_and_enveloped(self):
        application = create_app(self.settings)
        with patch("app.main._database_ready", return_value=False):
            response = TestClient(application).get("/api/v1/health")

        self.assertEqual(response.status_code, 503)
        self.assertEqual(response.json()["success"], False)
        self.assertEqual(response.json()["error_code"], "DATABASE_NOT_READY")

    def test_http_errors_use_error_envelope(self):
        application = create_app(self.settings)
        response = TestClient(application).get("/api/v1/not-a-route")

        self.assertEqual(response.status_code, 404)
        self.assertEqual(response.json()["success"], False)
        self.assertEqual(response.json()["error_code"], "HTTP_404")

