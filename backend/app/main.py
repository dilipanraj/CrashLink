"""CrashLink FastAPI application entrypoint and shared HTTP behavior."""

from __future__ import annotations

import logging
from collections.abc import Awaitable, Callable
from typing import Any

from fastapi import FastAPI, Request
from fastapi.encoders import jsonable_encoder
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from slowapi import Limiter
from slowapi.errors import RateLimitExceeded
from slowapi.middleware import SlowAPIMiddleware
from slowapi.util import get_remote_address
from starlette.exceptions import HTTPException as StarletteHTTPException
from starlette.middleware.cors import CORSMiddleware

from .config import Settings, get_settings
from .dependencies import get_current_user
from .routes.alerts import router as alerts_router
from .routes.contacts import router as contacts_router
from .routes.hospitals import router as hospitals_router
from .routes.incidents import router as incidents_router
from .routes.responders import router as responders_router
from .routes.users import router as users_router
from .routes.websocket import router as websocket_router


logger = logging.getLogger(__name__)


def _build_event_publisher():
    """Build a small app-scoped publisher with incident and role filtering.

    WebSocket handlers can register an already-authorized subscription through
    the returned ``subscribe`` function. AI events contain only minimized data;
    this publisher still requires both the subscribed incident and role to
    match before invoking a subscriber.
    """

    subscriptions: dict[str, list[tuple[str, Callable[[dict[str, Any]], Awaitable[None]]]]] = {}
    allowed_roles = {"VICTIM", "RESPONDER", "AMBULANCE_DRIVER", "HOSPITAL_STAFF", "ADMIN"}

    def subscribe(
        incident_id: str,
        role: str,
        send: Callable[[dict[str, Any]], Awaitable[None]],
    ) -> None:
        if role not in allowed_roles:
            raise ValueError("Unsupported subscriber role")
        subscriptions.setdefault(str(incident_id), []).append((role, send))

    def unsubscribe(
        incident_id: str,
        send: Callable[[dict[str, Any]], Awaitable[None]],
    ) -> None:
        key = str(incident_id)
        subscriptions[key] = [entry for entry in subscriptions.get(key, []) if entry[1] is not send]
        if not subscriptions[key]:
            subscriptions.pop(key, None)

    async def publish(event: dict[str, Any]) -> None:
        incident_id = str(event.get("incident_id", ""))
        for role, send in tuple(subscriptions.get(incident_id, ())):
            if role not in allowed_roles:
                continue
            try:
                await send(dict(event))
            except Exception:
                logger.warning("Incident event subscriber failed", exc_info=True)

    return publish, subscribe, unsubscribe


def _error_payload(message: str, error_code: str, details: Any | None = None) -> dict[str, Any]:
    payload: dict[str, Any] = {
        "success": False,
        "message": message,
        "error_code": error_code,
    }
    if details is not None:
        payload["details"] = details
    return payload


def _exception_message(detail: Any, fallback: str) -> str:
    if isinstance(detail, str) and detail:
        return detail
    if isinstance(detail, dict):
        message = detail.get("message")
        if isinstance(message, str) and message:
            return message
    return fallback


def _database_ready(settings: Settings) -> bool:
    """Check readiness through Dilipan's database module without leaking errors."""

    if not settings.database_url:
        return False
    try:
        from .database import check_database_health

        return bool(check_database_health())
    except Exception:
        # Connection, configuration, and driver details must not reach clients.
        logger.warning("Database readiness check failed", exc_info=True)
        return False


async def _http_exception_handler(_request: Request, exc: StarletteHTTPException) -> JSONResponse:
    status = exc.status_code
    error_code = f"HTTP_{status}"
    details = None
    if isinstance(exc.detail, dict):
        error_code = str(exc.detail.get("error_code") or error_code)
        details = exc.detail.get("details")
    return JSONResponse(
        status_code=status,
        content=_error_payload(
            _exception_message(exc.detail, "Request failed"),
            error_code,
            details,
        ),
        headers=exc.headers,
    )


async def _validation_exception_handler(
    _request: Request,
    exc: RequestValidationError,
) -> JSONResponse:
    return JSONResponse(
        status_code=422,
        content=_error_payload(
            "Request validation failed",
            "VALIDATION_ERROR",
            jsonable_encoder(exc.errors()),
        ),
    )


async def _rate_limit_exception_handler(_request: Request, _exc: RateLimitExceeded) -> JSONResponse:
    return JSONResponse(
        status_code=429,
        content=_error_payload("Rate limit exceeded", "RATE_LIMIT_EXCEEDED"),
    )


async def _unhandled_exception_handler(_request: Request, exc: Exception) -> JSONResponse:
    logger.error(
        "Unhandled application error",
        exc_info=(type(exc), exc, exc.__traceback__),
    )
    return JSONResponse(
        status_code=500,
        content=_error_payload("Internal server error", "INTERNAL_ERROR"),
    )


def create_app(settings: Settings | None = None) -> FastAPI:
    """Build the application, keeping settings injectable for offline tests."""

    config = settings or get_settings()
    api_prefix = config.api_prefix.rstrip("/") or ""
    rate_limits = [
        limit.strip()
        for limit in config.rate_limit_default.split(",")
        if limit.strip()
    ]
    limiter = Limiter(
        key_func=get_remote_address,
        default_limits=rate_limits,
    )

    app = FastAPI(title=config.app_name, version="1.0.0")
    publish_incident_event, subscribe_incident_event, unsubscribe_incident_event = _build_event_publisher()
    app.state.settings = config
    app.state.limiter = limiter
    app.state.publish_incident_event = publish_incident_event
    app.state.subscribe_incident_event = subscribe_incident_event
    app.state.unsubscribe_incident_event = unsubscribe_incident_event
    app.add_middleware(SlowAPIMiddleware)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=config.cors_origins_list,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )
    app.add_exception_handler(StarletteHTTPException, _http_exception_handler)
    app.add_exception_handler(RequestValidationError, _validation_exception_handler)
    app.add_exception_handler(RateLimitExceeded, _rate_limit_exception_handler)
    app.add_exception_handler(Exception, _unhandled_exception_handler)

    @app.get(f"{api_prefix}/health", tags=["health"])
    @limiter.limit("60/minute")
    async def health(request: Request) -> JSONResponse:
        del request  # Required by SlowAPI for the route decorator.
        database_ready = _database_ready(config)
        if database_ready:
            return JSONResponse(
                status_code=200,
                content={
                    "success": True,
                    "message": "CrashLink service is ready",
                    "data": {
                        "service": "ready",
                        "database": "ready",
                        "environment": config.app_env,
                        "demo_mode": config.demo_mode,
                    },
                },
            )
        return JSONResponse(
            status_code=503,
            content=_error_payload(
                "CrashLink service is running but the database is not ready",
                "DATABASE_NOT_READY",
                {
                    "service": "ready",
                    "database": "not_ready",
                    "environment": config.app_env,
                    "demo_mode": config.demo_mode,
                },
            ),
        )

    for router in (
        users_router,
        contacts_router,
        incidents_router,
        responders_router,
        hospitals_router,
        alerts_router,
    ):
        app.include_router(router, prefix=api_prefix)

    # Dilipan's factory owns the AI routes and worker. Import lazily because
    # its module imports the canonical database engine at startup.
    try:
        from .routes.ai import create_ai_router
    except (ImportError, RuntimeError) as exc:
        logger.warning("AI router unavailable during app startup: %s", type(exc).__name__)
    else:
        app.include_router(
            create_ai_router(get_current_user, publish_incident_event),
            prefix=api_prefix,
        )

    # Dilipan's ambulance factory owns dispatch persistence and lifecycle
    # rules. Mount it once with the shared auth dependency and filtered
    # post-commit event publisher required by the API contract.
    try:
        from .routes.ambulances import create_ambulance_router
    except (ImportError, RuntimeError) as exc:
        logger.warning("Ambulance router unavailable during app startup: %s", type(exc).__name__)
    else:
        app.include_router(
            create_ambulance_router(get_current_user, publish_incident_event),
            prefix=api_prefix,
        )
    # The WebSocket contract is intentionally outside the REST /api/v1 prefix.
    app.include_router(websocket_router)
    return app


app = create_app()

