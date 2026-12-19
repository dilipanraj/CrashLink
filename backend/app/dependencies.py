"""FastAPI dependencies shared by Fahima-owned routes."""

from __future__ import annotations

from collections.abc import Iterator
from typing import TYPE_CHECKING
from uuid import UUID

from fastapi import Depends, HTTPException, Request, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import select

from .config import Settings, get_settings
from .models import User
from .utils.security import AuthConfigurationError, AuthenticationError, verify_supabase_jwt

if TYPE_CHECKING:
    from sqlalchemy.orm import Session


bearer_scheme = HTTPBearer(auto_error=False)


def get_db() -> Iterator["Session"]:
    """Delegate request sessions to Dilipan's shared database boundary.

    The import is deliberately lazy: an unconfigured local checkout can still
    import the application and report a safe ``database: not_ready`` health
    status.  No engine, model, or migration is created in this module.
    """

    from .database import get_db as shared_get_db

    yield from shared_get_db()


def get_app_settings(request: Request) -> Settings:
    """Use the settings attached by create_app, including in isolated tests."""

    return getattr(request.app.state, "settings", get_settings())


def get_event_publisher(request: Request):
    """Return the app-scoped, incident/role-filtered async event publisher."""

    return request.app.state.publish_incident_event


def _auth_http_error(message: str, error_code: str, code: int = status.HTTP_401_UNAUTHORIZED) -> HTTPException:
    headers = {"WWW-Authenticate": "Bearer"} if code == status.HTTP_401_UNAUTHORIZED else None
    return HTTPException(
        status_code=code,
        detail={"message": message, "error_code": error_code},
        headers=headers,
    )


def get_current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
    db: "Session" = Depends(get_db),
    settings: Settings = Depends(get_app_settings),
) -> User:
    """Verify Supabase Auth, then resolve the active app profile from PostgreSQL."""

    if credentials is None or credentials.scheme.lower() != "bearer":
        raise _auth_http_error("Authentication required", "MISSING_TOKEN")
    try:
        claims = verify_supabase_jwt(credentials.credentials, settings)
    except AuthConfigurationError:
        raise _auth_http_error(
            "Authentication is not configured",
            "AUTH_NOT_CONFIGURED",
            status.HTTP_503_SERVICE_UNAVAILABLE,
        )
    except AuthenticationError:
        raise _auth_http_error("Invalid authentication token", "INVALID_TOKEN")

    subject = UUID(claims["sub"])
    user = db.scalar(select(User).where(User.id == subject))
    if user is None:
        raise _auth_http_error("Authenticated profile not found", "PROFILE_NOT_FOUND")
    if not user.is_active:
        raise _auth_http_error(
            "User account is inactive",
            "ACCOUNT_INACTIVE",
            status.HTTP_403_FORBIDDEN,
        )
    return user

