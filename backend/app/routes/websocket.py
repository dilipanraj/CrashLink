"""Authenticated, incident-scoped WebSocket delivery and privacy filtering."""

from __future__ import annotations

import asyncio
from copy import deepcopy
from dataclasses import dataclass
from datetime import UTC, datetime
from typing import Any, Awaitable, Callable
from uuid import UUID

from fastapi import APIRouter, WebSocket, WebSocketDisconnect
from sqlalchemy import select
from starlette.concurrency import run_in_threadpool

from ..dependencies import get_db
from ..models import Ambulance, AmbulanceDispatch, Hospital, HospitalPrealert, Incident, Responder, ResponderResponse, User
from ..schemas.enums import UserRole
from ..utils.security import AuthConfigurationError, AuthenticationError, verify_supabase_jwt


@dataclass
class _Subscription:
    incident_id: str
    role: str
    send: Callable[[dict[str, Any]], Awaitable[None]]
    user_id: str | None = None
    exact_location_allowed: bool = False


class ConnectionManager:
    """Small in-process hub used by the single-worker demo application."""

    _SENSITIVE_KEYS = {
        "latitude",
        "longitude",
        "location",
        "incident_location",
        "ambulance_location",
        "exact_location",
        "destination",
    }

    def __init__(self) -> None:
        self._subscriptions: dict[str, list[_Subscription]] = {}

    def subscribe(
        self,
        incident_id: str,
        role: str,
        send: Callable[[dict[str, Any]], Awaitable[None]],
        *,
        user_id: str | None = None,
        exact_location_allowed: bool = False,
    ) -> _Subscription:
        subscription = _Subscription(
            incident_id=str(incident_id),
            role=role,
            send=send,
            user_id=str(user_id) if user_id is not None else None,
            exact_location_allowed=exact_location_allowed,
        )
        self._subscriptions.setdefault(subscription.incident_id, []).append(subscription)
        return subscription

    def unsubscribe(
        self,
        incident_id: str,
        send: Callable[[dict[str, Any]], Awaitable[None]],
    ) -> None:
        key = str(incident_id)
        retained = [item for item in self._subscriptions.get(key, []) if item.send is not send]
        if retained:
            self._subscriptions[key] = retained
        else:
            self._subscriptions.pop(key, None)

    @classmethod
    def _scrub_for_responder(cls, value: Any, key: str | None = None) -> Any:
        if isinstance(value, dict):
            if key in cls._SENSITIVE_KEYS:
                return {"blurred": True, "radius_m": 200}
            result: dict[str, Any] = {}
            for child_key, child_value in value.items():
                normalized = str(child_key).lower()
                if normalized in {"latitude", "longitude"}:
                    continue
                if normalized in cls._SENSITIVE_KEYS:
                    result[child_key] = {"blurred": True, "radius_m": 200}
                    continue
                result[child_key] = cls._scrub_for_responder(child_value, normalized)
            return result
        if isinstance(value, list):
            return [cls._scrub_for_responder(item, key) for item in value]
        return value

    def _filtered_event(self, subscription: _Subscription, event: dict[str, Any]) -> dict[str, Any]:
        if subscription.exact_location_allowed:
            return deepcopy(event)
        payload = deepcopy(event)
        if "data" in payload:
            payload["data"] = self._scrub_for_responder(payload["data"])
        return payload

    @staticmethod
    def _is_recipient(event: dict[str, Any], subscription: _Subscription) -> bool:
        if not subscription.user_id:
            return False
        data = event.get("data") if isinstance(event.get("data"), dict) else {}
        candidates = {
            str(event.get("recipient_user_id")) if event.get("recipient_user_id") else None,
            str(data.get("recipient_user_id")) if data.get("recipient_user_id") else None,
            str(data.get("responder_user_id")) if data.get("responder_user_id") else None,
        }
        return subscription.user_id in candidates

    async def publish(self, event: dict[str, Any]) -> None:
        incident_id = str(event.get("incident_id", ""))
        for subscription in tuple(self._subscriptions.get(incident_id, ())):
            data = event.get("data") or {}
            recipient = data.get("recipient_user_id")
            if recipient and str(recipient) != subscription.user_id:
                continue
            if (
                subscription.role == UserRole.RESPONDER.value
                and event.get("event") == "RESPONDER_ACCEPTED"
                and self._is_recipient(event, subscription)
            ):
                subscription.exact_location_allowed = True
            try:
                await subscription.send(self._filtered_event(subscription, event))
            except Exception:
                self.unsubscribe(subscription.incident_id, subscription.send)


router = APIRouter(prefix="/ws", tags=["websocket"])


def make_incident_event(event_type: str, incident_id: UUID | str, data: dict[str, Any] | None = None) -> dict[str, Any]:
    """Create the minimized event envelope shared by REST background hooks."""

    return {
        "event": event_type,
        "incident_id": str(incident_id),
        "timestamp": datetime.now(UTC).isoformat().replace("+00:00", "Z"),
        "data": data or {},
    }


def _open_db():
    generator = get_db()
    return generator, next(generator)


def _resolve_user(db, claims: dict[str, Any]) -> User:
    try:
        subject = UUID(str(claims["sub"]))
    except (KeyError, TypeError, ValueError) as exc:
        raise AuthenticationError("Invalid token subject") from exc
    user = db.scalar(select(User).where(User.id == subject))
    if user is None or not user.is_active:
        raise AuthenticationError("Authenticated profile is inactive or missing")
    return user


def _authorize_incident(db, user: User, incident_id: UUID) -> tuple[Incident, bool]:
    incident = db.scalar(select(Incident).where(Incident.id == incident_id))
    if incident is None or not incident.demo_mode:
        raise PermissionError("Incident unavailable")
    if user.role == UserRole.ADMIN.value or user.id in {incident.reported_by, incident.victim_user_id}:
        return incident, user.role != UserRole.RESPONDER.value

    if user.role == UserRole.RESPONDER.value:
        responder = db.scalar(select(Responder).where(Responder.user_id == user.id))
        response = (
            db.scalar(
                select(ResponderResponse).where(
                    ResponderResponse.incident_id == incident.id,
                    ResponderResponse.responder_id == responder.id,
                )
            )
            if responder is not None
            else None
        )
        if response is not None and response.status not in {"DECLINED", "CANCELLED"}:
            return incident, incident.status == "ACTIVE" and response.status in {
                "ACCEPTED", "ON_MY_WAY", "ON_SCENE", "NEED_MORE_HELP",
            }

    if user.role == UserRole.AMBULANCE_DRIVER.value:
        dispatch = db.scalar(
            select(AmbulanceDispatch)
            .join(Ambulance, Ambulance.id == AmbulanceDispatch.ambulance_id)
            .where(
                AmbulanceDispatch.incident_id == incident.id,
                Ambulance.driver_user_id == user.id,
                AmbulanceDispatch.status.not_in(("DECLINED", "CANCELLED")),
            ).limit(1)
        )
        if dispatch is not None and dispatch.status not in {"DECLINED", "CANCELLED"}:
            return incident, incident.status == "ACTIVE"

    if user.role == UserRole.HOSPITAL_STAFF.value:
        prealert = db.scalar(
            select(HospitalPrealert)
            .join(Hospital, Hospital.id == HospitalPrealert.hospital_id)
            .where(
                HospitalPrealert.incident_id == incident.id,
                Hospital.staff_user_id == user.id,
                HospitalPrealert.status.not_in(("REJECTED", "CANCELLED")),
            ).limit(1)
        )
        if prealert is not None and prealert.status not in {"REJECTED", "CANCELLED"}:
            return incident, False

    raise PermissionError("Incident subscription is not authorized")


async def _reject(websocket: WebSocket, code: int, message: str) -> None:
    await websocket.close(code=code, reason=message)


def _session_access(claims, incident_id=None):
    # The original JWT has already passed signature, issuer and audience checks.
    expiry = claims.get("exp")
    if expiry is not None and datetime.now(UTC).timestamp() >= float(expiry):
        raise AuthenticationError("Session expired")
    generator, db = _open_db()
    try:
        user = _resolve_user(db, claims)
        exact = False
        if incident_id is not None:
            incident, exact = _authorize_incident(db, user, incident_id)
            exact = exact and incident.status == "ACTIVE"
        return user.role, str(user.id), exact
    finally:
        generator.close()


@router.websocket("/incidents")
async def incident_socket(websocket: WebSocket):
    """Authenticate and bind one incident using the Phase 6D protocol."""

    settings = websocket.app.state.settings
    origin = websocket.headers.get("origin")
    if origin and origin not in settings.cors_origins_list:
        await _reject(websocket, 4403, "Origin not allowed")
        return
    await websocket.accept()
    incident_id = None
    subscribed = False
    closed = False
    try:
        first = await asyncio.wait_for(websocket.receive_json(), timeout=10)
        if not isinstance(first, dict) or first.get("type") not in {"auth", "authenticate"}:
            raise AuthenticationError("First message must authenticate")
        token = first.get("access_token") or first.get("token")
        if not isinstance(token, str) or not token:
            raise AuthenticationError("Missing token")
        claims = await run_in_threadpool(verify_supabase_jwt, token, settings)

        raw_incident = first.get("incident_id")
        if raw_incident is None:
            role, _, _ = await run_in_threadpool(_session_access, claims)
            await websocket.send_json({"event": "AUTHENTICATED", "data": {"role": role}})
            request = await asyncio.wait_for(websocket.receive_json(), timeout=10)
            if not isinstance(request, dict) or request.get("type") != "subscribe":
                await _reject(websocket, 4400, "Incident subscription required")
                return
            raw_incident = request.get("incident_id")
        try:
            incident_id = UUID(str(raw_incident))
        except ValueError:
            raise PermissionError("Invalid incident ID") from None
        role, user_id, exact = await run_in_threadpool(_session_access, claims, incident_id)

        async def check_current_access():
            current_role, current_id, may_see_exact = await run_in_threadpool(
                _session_access, claims, incident_id
            )
            if current_id != user_id or current_role != role:
                raise PermissionError("Incident privileges changed")
            return may_see_exact

        async def send(event):
            nonlocal closed
            if closed:
                return
            try:
                may_see_exact = await check_current_access()
            except (AuthenticationError, PermissionError) as exc:
                closed = True
                await _reject(websocket, 4401 if isinstance(exc, AuthenticationError) else 4403,
                              "Subscription authorization changed")
                return
            data = event.get("data") or {}
            if not may_see_exact:
                event = {**event, "data": ConnectionManager._scrub_for_responder(data)}
            await websocket.send_json(event)

        await websocket.send_json({
            "event": "AUTHENTICATED",
            "data": {"incident_id": str(incident_id), "role": role},
        })
        websocket.app.state.subscribe_incident_event(
            str(incident_id), role, send, user_id=user_id, exact_location_allowed=exact,
        )
        subscribed = True
        while not closed:
            expiry = claims.get("exp")
            timeout = min(70, max(0, float(expiry) - datetime.now(UTC).timestamp())) if expiry else 70
            try:
                message = await asyncio.wait_for(websocket.receive_json(), timeout=timeout)
            except asyncio.TimeoutError:
                if expiry and datetime.now(UTC).timestamp() >= float(expiry):
                    raise AuthenticationError("Session expired") from None
                await _reject(websocket, 1012, "Connection idle")
                return
            if closed:
                return
            await check_current_access()
            if isinstance(message, dict) and message.get("type") == "ping":
                await websocket.send_json({"event": "pong", "timestamp": datetime.now(UTC).isoformat()})
            elif isinstance(message, dict) and message.get("type") == "subscribe":
                if str(message.get("incident_id")) != str(incident_id):
                    raise PermissionError("Changing incidents requires a new connection")
                await websocket.send_json({"event": "SUBSCRIBED", "data": {"incident_id": str(incident_id)}})
            else:
                await _reject(websocket, 4400, "Unsupported WebSocket message")
                return
    except (AuthConfigurationError, AuthenticationError):
        if not closed:
            await _reject(websocket, 4401, "Invalid or expired authentication")
    except PermissionError:
        if not closed:
            await _reject(websocket, 4403, "Incident subscription is not authorized")
    except (ValueError, asyncio.TimeoutError):
        if not closed:
            await _reject(websocket, 4400, "Invalid or incomplete WebSocket message")
    except WebSocketDisconnect:
        pass
    finally:
        if subscribed:
            websocket.app.state.unsubscribe_incident_event(str(incident_id), send)
