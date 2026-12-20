"""Responder matching, privacy, safety-gated acceptance, and escalation."""

from __future__ import annotations

from datetime import UTC, datetime, timedelta
from uuid import UUID, uuid4

from sqlalchemy import select
from sqlalchemy.orm import Session

from .ambulance_service import confirmed_scene
from ..models import AuditLog, Incident, IncidentEvent, Responder, ResponderResponse, User
from ..schemas.responders import (
    BlurredResponderLocation,
    ExactResponderLocation,
    ResponderInvitationPage,
    ResponderInvitationRead,
    ResponderMeRead,
)
from ..schemas.enums import ResponderAssignedRole, ResponderResponseStatus, UserRole
from ..utils.geo import blur_location, haversine_km
from .alert_service import create_alert


class ResponderNotFoundError(LookupError):
    pass


class ResponderForbiddenError(PermissionError):
    pass


class ResponderConflictError(RuntimeError):
    pass


def _commit(db: Session) -> None:
    try:
        db.commit()
    except Exception:
        db.rollback()
        raise


def _fresh(timestamp: datetime | None, now: datetime, stale_seconds: int) -> bool:
    if timestamp is None or timestamp.tzinfo is None:
        return False
    age = now - timestamp.astimezone(UTC)
    return timedelta(0) <= age <= timedelta(seconds=stale_seconds)


def _require_responder(db: Session, user: User) -> Responder:
    if user.role != UserRole.RESPONDER.value:
        raise ResponderForbiddenError("Responder role required")
    responder = db.scalar(select(Responder).where(Responder.user_id == user.id))
    if responder is None:
        raise ResponderNotFoundError("Responder profile not found")
    return responder


def _event(incident_id: UUID, actor_id: UUID | None, event_type: str, message: str, now: datetime, metadata=None):
    return IncidentEvent(
        id=uuid4(),
        incident_id=incident_id,
        actor_user_id=actor_id,
        event_type=event_type,
        message=message,
        event_metadata=metadata or {},
        created_at=now,
    )


def _audit(incident_id: UUID, actor_id: UUID | None, action: str, now: datetime, metadata=None):
    return AuditLog(
        id=uuid4(),
        actor_user_id=actor_id,
        action=action,
        entity_type="INCIDENT",
        entity_id=incident_id,
        audit_metadata=metadata or {},
        created_at=now,
    )


def responder_to_read(responder: Responder, *, now: datetime, stale_seconds: int) -> ResponderMeRead:
    return ResponderMeRead(
        id=str(responder.id),
        user_id=str(responder.user_id),
        verification_status=responder.verification_status,
        skills=responder.skills or [],
        is_available=responder.is_available,
        latitude=responder.latitude,
        longitude=responder.longitude,
        location_updated_at=responder.location_updated_at,
        gps_stale=not _fresh(responder.location_updated_at, now, stale_seconds),
    )


def _assigned_role(responder: Responder) -> str:
    skills = set(responder.skills or [])
    if "SCENE_SAFETY" in skills:
        return ResponderAssignedRole.SCENE_SAFETY.value
    if skills.intersection({"FIRST_AID", "CPR", "BLEEDING_CONTROL"}):
        return ResponderAssignedRole.TRAINED_FIRST_AID_SUPPORT.value
    return ResponderAssignedRole.EMS_COORDINATION.value


def _view(
    response: ResponderResponse,
    incident: Incident,
    *,
    exact_allowed: bool,
) -> ResponderInvitationRead:
    blurred = (blur_location(incident.latitude, incident.longitude)
               if incident.latitude is not None and incident.longitude is not None else None)
    exact = None
    if exact_allowed and incident.status == "ACTIVE" and confirmed_scene(incident):
        exact = ExactResponderLocation(latitude=incident.latitude, longitude=incident.longitude)
    return ResponderInvitationRead(
        response_id=str(response.id),
        incident_id=str(incident.id),
        incident_type=incident.incident_type,
        urgency_level=incident.severity_level or "UNKNOWN",
        location=BlurredResponderLocation(**blurred) if blurred else None,
        exact_location=exact,
        status=response.status,
        assigned_role=response.assigned_role,
    )


def get_my_responder(db: Session, user: User, *, now: datetime, stale_seconds: int) -> ResponderMeRead:
    return responder_to_read(_require_responder(db, user), now=now, stale_seconds=stale_seconds)


def set_availability(
    db: Session,
    user: User,
    is_available: bool,
    *,
    now: datetime,
    stale_seconds: int = 60,
) -> ResponderMeRead:
    responder = _require_responder(db, user)
    if is_available and responder.verification_status != "DEMO_VERIFIED":
        raise ResponderConflictError("Only DEMO_VERIFIED responders can become available")
    responder.is_available = is_available
    if not is_available:
        responder.latitude = None
        responder.longitude = None
        responder.location_updated_at = None
    _commit(db)
    return responder_to_read(responder, now=now, stale_seconds=stale_seconds)


def response_to_view(
    response: ResponderResponse,
    incident: Incident,
    *,
    exact_allowed: bool = False,
) -> ResponderInvitationRead:
    """Serialize an invitation using the pre-acceptance privacy boundary."""

    return _view(response, incident, exact_allowed=exact_allowed)


def update_location(
    db: Session,
    user: User,
    *,
    latitude: float,
    longitude: float,
    location_updated_at: datetime | None,
    now: datetime,
    stale_seconds: int,
) -> ResponderMeRead:
    responder = _require_responder(db, user)
    if responder.verification_status != "DEMO_VERIFIED":
        raise ResponderConflictError("Responder is not verified")
    recorded_at = location_updated_at or now
    if recorded_at > now + timedelta(minutes=5):
        raise ResponderConflictError("Location timestamp is too far in the future")
    if not _fresh(recorded_at, now, stale_seconds):
        raise ResponderConflictError("Location update is stale")
    responder.latitude = latitude
    responder.longitude = longitude
    responder.location_updated_at = recorded_at
    _commit(db)
    return responder_to_read(responder, now=now, stale_seconds=stale_seconds)


def match_responders(
    db: Session,
    incident: Incident,
    *,
    radius_km: float,
    stale_seconds: int,
    now: datetime,
) -> list[tuple[Responder, float]]:
    if incident.status != "ACTIVE" or incident.is_synthetic or not incident.demo_mode:
        raise ResponderConflictError("Only active demonstration incidents can match responders")
    if not confirmed_scene(incident):
        raise ResponderConflictError("A confirmed incident location is required")
    responders = db.scalars(
        select(Responder).join(User, User.id == Responder.user_id).where(
            User.is_active, User.role == "RESPONDER",
            Responder.verification_status == "DEMO_VERIFIED",
            Responder.is_available.is_(True),
        )
    ).all()
    matches: list[tuple[Responder, float]] = []
    for responder in responders:
        if responder.latitude is None or responder.longitude is None:
            continue
        if not _fresh(responder.location_updated_at, now, stale_seconds):
            continue
        distance = haversine_km(
            incident.latitude,
            incident.longitude,
            responder.latitude,
            responder.longitude,
        )
        if distance <= radius_km:
            matches.append((responder, distance))
    return sorted(matches, key=lambda item: (item[1], str(item[0].id)))


def _ensure_invitation(db: Session, incident: Incident, responder: Responder, *, now: datetime) -> tuple[ResponderResponse, bool]:
    existing = db.scalar(
        select(ResponderResponse).where(
            ResponderResponse.incident_id == incident.id,
            ResponderResponse.responder_id == responder.id,
        )
    )
    if existing is not None:
        return existing, False
    response = ResponderResponse(
        id=uuid4(),
        incident_id=incident.id,
        responder_id=responder.id,
        status=ResponderResponseStatus.INVITED.value,
        invited_at=now,
        updated_at=now,
    )
    db.add(response)
    db.add(_event(incident.id, incident.reported_by, "RESPONDER_INVITED", "Responder invitation created", now))
    create_alert(
        db,
        incident=incident,
        channel="IN_APP",
        alert_type="RESPONDER_INVITED",
        message=f"New responder invitation for {incident.incident_code}.",
        recipient_user_id=responder.user_id,
        now=now,
    )
    return response, True


def invite_nearby_responders(
    db: Session,
    incident: Incident,
    *,
    radius_km: float,
    stale_seconds: int,
    now: datetime,
) -> list[tuple[UUID, UUID]]:
    # The caller holds the incident row lock across matching and insertion.
    matches = match_responders(db, incident, radius_km=radius_km,
                               stale_seconds=stale_seconds, now=now)
    inserted = []
    for responder, _distance in matches:
        response, created = _ensure_invitation(db, incident, responder, now=now)
        if created:
            inserted.append((response.id, responder.user_id))
    return inserted


def _get_response_for_user(db: Session, user: User, response_id: UUID) -> tuple[ResponderResponse, Responder, Incident]:
    if user.role != UserRole.RESPONDER.value:
        raise ResponderForbiddenError("Responder role required")
    response = db.scalar(select(ResponderResponse).where(ResponderResponse.id == response_id))
    if response is None:
        raise ResponderNotFoundError("Responder invitation not found")
    responder = db.scalar(select(Responder).where(Responder.id == response.responder_id))
    incident = db.scalar(select(Incident).where(Incident.id == response.incident_id)
                         .with_for_update().execution_options(populate_existing=True))
    if responder is None or incident is None:
        raise ResponderNotFoundError("Responder invitation not found")
    if responder.user_id != user.id:
        raise ResponderForbiddenError("Responder invitation is not assigned to this user")
    if isinstance(db, Session):
        db.refresh(response)
    return response, responder, incident


def list_invitations(
    db: Session,
    user: User,
    *,
    now: datetime,
) -> ResponderInvitationPage:
    responder = _require_responder(db, user)
    responses = db.scalars(
        select(ResponderResponse)
        .where(ResponderResponse.responder_id == responder.id)
        .order_by(ResponderResponse.invited_at.desc(), ResponderResponse.id.desc())
    ).all()
    items = []
    for response in responses:
        incident = response.incident or db.scalar(select(Incident).where(Incident.id == response.incident_id))
        if incident is not None and incident.latitude is not None and incident.longitude is not None:
            items.append(_view(response, incident, exact_allowed=response.status in {"ACCEPTED", "ON_MY_WAY", "ON_SCENE", "NEED_MORE_HELP"}))
    return ResponderInvitationPage(items=items, total=len(items))


def accept_invitation(db: Session, user: User, response_id: UUID, *, now: datetime, safety_checklist_confirmed: bool) -> ResponderInvitationRead:
    if not safety_checklist_confirmed:
        raise ResponderConflictError("Safety checklist confirmation is required")
    response, responder, incident = _get_response_for_user(db, user, response_id)
    if incident.status != "ACTIVE" or incident.is_synthetic or not incident.demo_mode:
        raise ResponderConflictError("Only active demonstration incidents can be accepted")
    if not confirmed_scene(incident):
        raise ResponderConflictError("A confirmed incident location is required")
    if responder.verification_status != "DEMO_VERIFIED":
        raise ResponderConflictError("Responder is not verified")
    if response.status != ResponderResponseStatus.INVITED.value:
        raise ResponderConflictError("Invitation is no longer pending")
    response.status = ResponderResponseStatus.ACCEPTED.value
    response.safety_checklist_confirmed = True
    response.assigned_role = _assigned_role(responder)
    response.accepted_at = now
    response.updated_at = now
    db.add(_event(incident.id, user.id, "RESPONDER_ACCEPTED", "Responder accepted after safety checklist", now, {"assigned_role": response.assigned_role}))
    db.add(_audit(incident.id, user.id, "RESPONDER_ACCEPTED", now, {"assigned_role": response.assigned_role}))
    _commit(db)
    return _view(response, incident, exact_allowed=True)


def decline_invitation(db: Session, user: User, response_id: UUID, *, now: datetime) -> ResponderInvitationRead:
    response, _responder, incident = _get_response_for_user(db, user, response_id)
    if response.status != ResponderResponseStatus.INVITED.value:
        raise ResponderConflictError("Only a pending invitation can be declined")
    response.status = ResponderResponseStatus.DECLINED.value
    response.updated_at = now
    db.add(_event(incident.id, user.id, "RESPONDER_DECLINED", "Responder declined invitation", now))
    _commit(db)
    return _view(response, incident, exact_allowed=False)


_TRANSITIONS = {
    "ACCEPTED": {"ON_MY_WAY"},
    "ON_MY_WAY": {"ON_SCENE", "NEED_MORE_HELP"},
    "ON_SCENE": {"COMPLETED", "NEED_MORE_HELP"},
    "NEED_MORE_HELP": {"ON_SCENE", "COMPLETED"},
}


def update_response_status(db: Session, user: User, response_id: UUID, target: str, *, now: datetime) -> ResponderInvitationRead:
    response, _responder, incident = _get_response_for_user(db, user, response_id)
    if incident.status != "ACTIVE":
        raise ResponderConflictError("Closed incidents cannot update responder status")
    if target not in _TRANSITIONS.get(response.status, set()):
        raise ResponderConflictError(f"Invalid responder transition: {response.status} -> {target}")
    response.status = target
    response.updated_at = now
    if target == "ON_SCENE":
        response.arrived_at = now
        event_type = "RESPONDER_ON_SCENE"
    else:
        event_type = "RESPONDER_STATUS_UPDATED"
    db.add(_event(incident.id, user.id, event_type, f"Responder status changed to {target}", now, {"status": target}))
    _commit(db)
    return _view(response, incident, exact_allowed=True)


def escalate_invitation(
    db: Session,
    user: User,
    response_id: UUID,
    *,
    now: datetime,
    escalation_radius_km: float,
    stale_seconds: int,
) -> ResponderInvitationPage:
    response, _responder, incident = _get_response_for_user(db, user, response_id)
    if incident.status != "ACTIVE" or incident.is_synthetic or not incident.demo_mode:
        raise ResponderConflictError("Only active demonstration incidents can escalate")
    if not confirmed_scene(incident):
        raise ResponderConflictError("A confirmed incident location is required")
    if response.status == "NEED_MORE_HELP":
        return ResponderInvitationPage(items=[_view(response, incident, exact_allowed=True)], total=1)
    if response.status not in {"ACCEPTED", "ON_MY_WAY", "ON_SCENE", "NEED_MORE_HELP"}:
        raise ResponderConflictError("Responder is not eligible to escalate")
    response.status = ResponderResponseStatus.NEED_MORE_HELP.value
    response.updated_at = now
    db.add(_event(incident.id, user.id, "RESPONDER_ESCALATED", "Responder requested more help", now, {"radius_km": escalation_radius_km}))
    db.add(_audit(incident.id, user.id, "RESPONDER_ESCALATED", now, {"radius_km": escalation_radius_km}))
    admins = db.scalars(select(User).where(User.role == UserRole.ADMIN.value, User.is_active.is_(True))).all()
    for admin in admins:
        create_alert(
            db,
            incident=incident,
            channel="IN_APP",
            alert_type="RESPONDER_ESCALATED",
            message=f"Responder requested more help for {incident.incident_code}.",
            recipient_user_id=admin.id,
            now=now,
        )
    matches = match_responders(
        db,
        incident,
        radius_km=escalation_radius_km,
        stale_seconds=stale_seconds,
        now=now,
    )
    for responder, _distance in matches:
        if responder.id != response.responder_id:
            _ensure_invitation(db, incident, responder, now=now)
    _commit(db)
    return ResponderInvitationPage(
        items=[_view(response, incident, exact_allowed=True)],
        total=1,
    )

