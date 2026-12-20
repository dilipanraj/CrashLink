"""Application settings loaded from the backend ``.env`` file and the environment."""

from __future__ import annotations

import json
from functools import lru_cache
from pathlib import Path
from typing import Final
from urllib.parse import urlsplit

from pydantic import Field, SecretStr, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


BACKEND_ENV_FILE: Final[Path] = Path(__file__).resolve().parents[1] / ".env"


class Settings(BaseSettings):
    """Runtime configuration for the FastAPI application.

    Secrets are represented as ``SecretStr`` values so an accidental settings
    repr cannot print them.  The database module remains the owner of database
    engine creation and reads the same ``DATABASE_URL`` environment variable.
    """

    app_name: str = "CrashLink"
    app_env: str = "development"
    api_prefix: str = "/api/v1"
    log_level: str = "INFO"

    # The URL is intentionally optional here so the application can boot and
    # expose a non-ready health response in an unconfigured local checkout.
    database_url: str | None = Field(default=None, repr=False)

    supabase_url: str | None = None
    supabase_anon_key: SecretStr | None = Field(default=None, repr=False)
    supabase_jwt_secret: SecretStr | None = Field(default=None, repr=False)
    supabase_jwks_url: str | None = None
    supabase_issuer: str | None = None
    supabase_audience: str | None = None

    supabase_jwt_issuer: str | None = None
    supabase_jwt_audience: str | None = None

    frontend_url: str = "http://localhost:5173"
    # Comma-separated or JSON-list form is accepted; FRONTEND_URL is always
    # included as the primary browser origin.
    cors_origins: str | None = None

    demo_mode: bool = True
    allow_unknown_incident_location: bool = False
    gps_stale_seconds: int = Field(default=60, ge=1)
    responder_initial_radius_km: float = Field(default=1.0, gt=0)
    responder_escalation_radius_km: float = Field(default=3.0, gt=0)

    mock_sms_enabled: bool = True
    twilio_account_sid: str | None = Field(default=None, repr=False)
    twilio_auth_token: SecretStr | None = Field(default=None, repr=False)
    twilio_from_number: str | None = None

    gemini_api_key: SecretStr | None = Field(default=None, repr=False)
    gemini_model: str | None = None
    openrouteservice_api_key: SecretStr | None = Field(default=None, repr=False)

    rate_limit_default: str = "100/minute"

    model_config = SettingsConfigDict(
        env_file=str(BACKEND_ENV_FILE),
        env_file_encoding="utf-8",
        case_sensitive=False,
        extra="ignore",
    )

    @model_validator(mode="after")
    def validate_settings(self):
        for canonical, alias in (
            (self.supabase_jwt_issuer, self.supabase_issuer),
            (self.supabase_jwt_audience, self.supabase_audience),
        ):
            if canonical and alias and canonical.strip().rstrip("/") != alias.strip().rstrip("/"):
                raise ValueError("Conflicting canonical and legacy Supabase JWT settings")
        self.supabase_issuer = self.supabase_jwt_issuer or self.supabase_issuer
        self.supabase_audience = self.supabase_jwt_audience or self.supabase_audience or "authenticated"
        _ = self.cors_origins_list
        return self

    @property
    def cors_origins_list(self) -> list[str]:
        """Return a de-duplicated CORS allowlist without credentials or paths."""

        values: list[str] = []
        raw = (self.cors_origins or "").strip()
        if raw:
            try:
                parsed = json.loads(raw)
            except json.JSONDecodeError:
                parsed = raw.split(",")
            if isinstance(parsed, list):
                values.extend(str(item) for item in parsed)
            elif isinstance(parsed, str):
                values.extend(parsed.split(","))

        values.append(self.frontend_url)
        result: list[str] = []
        for value in values:
            origin = value.strip().rstrip("/")
            if not origin:
                continue
            url = urlsplit(origin)
            if (url.scheme not in {"https", "http"} or not url.hostname or url.username
                    or url.password or url.path or url.query or url.fragment or "*" in origin):
                raise ValueError("CORS requires explicit HTTP(S) origins")
            if origin not in result:
                result.append(origin)
        return result

    @property
    def supabase_jwks_endpoint(self) -> str | None:
        """Return the configured JWKS URL, or Supabase's standard endpoint."""

        if self.supabase_jwks_url:
            return self.supabase_jwks_url
        if self.supabase_url:
            return f"{self.supabase_url.rstrip('/')}/auth/v1/.well-known/jwks.json"
        return None


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    """Return the process-wide immutable-by-convention settings instance."""

    return Settings()

