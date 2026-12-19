"""Responder availability, privacy-filtered invitations, and escalation routes."""

from datetime import UTC, datetime
from uuid import UUID

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Query, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..config import Settings
from ..dependencies import get_app_settings, get_current_user, get_db, get_event_publisher
from ..models import Incident, Responder, ResponderResponse, User
from ..schemas import SuccessEnvelope
from ..schemas.responders import (
    ResponderAccept,
    ResponderAvailabilityUpdate,
    ResponderLocationUpdate,
    ResponderStatusUpdate,
)
from ..schemas.enums import UserRole
from ..services.incident_service import IncidentForbiddenError, IncidentNotFoundError, get_incident_for_user
from ..services.responder_service import (
    ResponderConflictError,
    ResponderForbiddenError,
    ResponderNotFoundError,
    accept_invitation,
    decline_invitation,
    escalate_invitation,
    get_my_responder,
    invite_nearby_responders,
    list_invitations,
    response_to_view,
    set_availability,
    update_location,
    update_response_status,
)
from .websocket import make_incident_event


router = APIRouter(tags=["responders"])


def _raise_service_error(exc: Exception) -> None:
    if isinstance(exc, ResponderNotFoundError):
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={"message": str(exc), "error_code": "RESPONDER_NOT_FOUND"},
        )
    if isinstance(exc, ResponderForbiddenError):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail={"message": str(exc), "error_code": "RESPONDER_FORBIDDEN"},
        )
    raise HTTPException(
        status_code=status.HTTP_409_CONFLICT,
        detail={"message": str(exc), "error_code": "RESPONDER_CONFLICT"},
    )


def _schedule_event(background_tasks: BackgroundTasks, publisher, event_type: str, incident_id, data=None) -> None:
    background_tasks.add_task(publisher, make_incident_event(event_type, incident_id, data))


def _incident_for_nearby(db: Session, user: User, incident_id: UUID) -> Incident:
    """Authorize the incident owner/admin, or a responder already assigned to it."""

    try:
        return get_incident_for_user(db, user, incident_id)
    except IncidentNotFoundError:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={"message": "Incident not found", "error_code": "INCIDENT_NOT_FOUND"},
        )
    except IncidentForbiddenError:
        if user.role != UserRole.RESPONDER.value:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail={"message": "Incident access is not authorized", "error_code": "INCIDENT_FORBIDDEN"},
            )
        responder = db.scalar(select(Responder).where(Responder.user_id == user.id))
        if responder is None:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail={"message": "Responder profile is required", "error_code": "RESPONDER_FORBIDDEN"},
            )
        assigned = db.scalar(
            select(ResponderResponse).where(
                ResponderResponse.incident_id == incident_id,
                ResponderResponse.responder_id == responder.id,
            )
        )
        if assigned is None:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail={"message": "Incident access is not authorized", "error_code": "INCIDENT_FORBIDDEN"},
            )
        incident = db.scalar(select(Incident).where(Incident.id == incident_id))
        if incident is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail={"message": "Incident not found", "error_code": "INCIDENT_NOT_FOUND"},
            )
        return incident


@router.get("/responders/me", response_model=SuccessEnvelope)
def read_me(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_app_settings),
):
    try:
        responder = get_my_responder(
            db,
            current_user,
            now=datetime.now(UTC),
            stale_seconds=settings.gps_stale_seconds,
        )
    except (ResponderConflictError, ResponderForbiddenError, ResponderNotFoundError) as exc:
        _raise_service_error(exc)
    return {"success": True, "message": "Responder profile returned", "data": responder}


@router.patch("/responders/me/availability", response_model=SuccessEnvelope)
def change_availability(
    payload: ResponderAvailabilityUpdate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_app_settings),
):
    try:
        responder = set_availability(
            db,
            current_user,
            payload.is_available,
            now=datetime.now(UTC),
            stale_seconds=settings.gps_stale_seconds,
        )
    except (ResponderConflictError, ResponderForbiddenError, ResponderNotFoundError) as exc:
        _raise_service_error(exc)
    return {"success": True, "message": "Responder availability updated", "data": responder}


@router.patch("/responders/me/location", response_model=SuccessEnvelope)
def change_location(
    payload: ResponderLocationUpdate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_app_settings),
):
    try:
        responder = update_location(
            db,
            current_user,
            latitude=payload.latitude,
            longitude=payload.longitude,
            location_updated_at=payload.location_updated_at,
            now=datetime.now(UTC),
            stale_seconds=settings.gps_stale_seconds,
        )
    except (ResponderConflictError, ResponderForbiddenError, ResponderNotFoundError) as exc:
        _raise_service_error(exc)
    return {"success": True, "message": "Responder location updated", "data": responder}


@router.get("/responders/me/invitations", response_model=SuccessEnvelope)
def my_invitations(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    try:
        page = list_invitations(db, current_user, now=datetime.now(UTC))
    except (ResponderConflictError, ResponderForbiddenError, ResponderNotFoundError) as exc:
        _raise_service_error(exc)
    return {"success": True, "message": "Responder invitations returned", "data": page}


@router.get("/responders/nearby", response_model=SuccessEnvelope)
def nearby(
    background_tasks: BackgroundTasks,
    incident_id: UUID = Query(...),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_app_settings),
    publisher=Depends(get_event_publisher),
):
    incident = _incident_for_nearby(db, current_user, incident_id)
    now = datetime.now(UTC)
    radius = settings.responder_initial_radius_km
    if db.scalar(
        select(ResponderResponse.id).where(
            ResponderResponse.incident_id == incident.id,
            ResponderResponse.status == "NEED_MORE_HELP",
        )
    ) is not None:
        radius = settings.responder_escalation_radius_km
    try:
        matches = invite_nearby_responders(
            db,
            incident,
            radius_km=radius,
            stale_seconds=settings.gps_stale_seconds,
            now=now,
        )
    except ResponderConflictError as exc:
        _raise_service_error(exc)
    page = {
        "items": [response_to_view(response, incident) for response, _distance in matches],
        "total": len(matches),
    }
    for response, _distance in matches:
        _schedule_event(
            background_tasks,
            publisher,
            "RESPONDER_INVITED",
            incident.id,
            {"response_id": str(response.id)},
        )
    return {"success": True, "message": "Nearby responders returned", "data": page}


@router.post("/responder-responses/{response_id}/accept", response_model=SuccessEnvelope)
def accept(
    response_id: UUID,
    payload: ResponderAccept,
    background_tasks: BackgroundTasks,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
    publisher=Depends(get_event_publisher),
):
    try:
        invitation = accept_invitation(
            db,
            current_user,
            response_id,
            now=datetime.now(UTC),
            safety_checklist_confirmed=payload.safety_checklist_confirmed,
        )
    except (ResponderConflictError, ResponderForbiddenError, ResponderNotFoundError) as exc:
        _raise_service_error(exc)
    _schedule_event(
        background_tasks,
        publisher,
        "RESPONDER_ACCEPTED",
        invitation.incident_id,
        {"response_id": invitation.response_id, "responder_user_id": str(current_user.id)},
    )
    return {"success": True, "message": "Responder invitation accepted", "data": invitation}


@router.post("/responder-responses/{response_id}/decline", response_model=SuccessEnvelope)
def decline(
    response_id: UUID,
    background_tasks: BackgroundTasks,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
    publisher=Depends(get_event_publisher),
):
    try:
        invitation = decline_invitation(db, current_user, response_id, now=datetime.now(UTC))
    except (ResponderConflictError, ResponderForbiddenError, ResponderNotFoundError) as exc:
        _raise_service_error(exc)
    _schedule_event(background_tasks, publisher, "RESPONDER_DECLINED", invitation.incident_id, {"response_id": invitation.response_id})
    return {"success": True, "message": "Responder invitation declined", "data": invitation}


@router.patch("/responder-responses/{response_id}/status", response_model=SuccessEnvelope)
def status_update(
    response_id: UUID,
    payload: ResponderStatusUpdate,
    background_tasks: BackgroundTasks,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
    publisher=Depends(get_event_publisher),
):
    try:
        invitation = update_response_status(
            db,
            current_user,
            response_id,
            payload.status.value,
            now=datetime.now(UTC),
        )
    except (ResponderConflictError, ResponderForbiddenError, ResponderNotFoundError) as exc:
        _raise_service_error(exc)
    if payload.status.value == "ON_SCENE":
        _schedule_event(
            background_tasks,
            publisher,
            "RESPONDER_ON_SCENE",
            invitation.incident_id,
            {"response_id": invitation.response_id, "responder_user_id": str(current_user.id)},
        )
    return {"success": True, "message": "Responder status updated", "data": invitation}


@router.post("/responder-responses/{response_id}/escalate", response_model=SuccessEnvelope)
def escalate(
    response_id: UUID,
    background_tasks: BackgroundTasks,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_app_settings),
    publisher=Depends(get_event_publisher),
):
    try:
        page = escalate_invitation(
            db,
            current_user,
            response_id,
            now=datetime.now(UTC),
            escalation_radius_km=settings.responder_escalation_radius_km,
            stale_seconds=settings.gps_stale_seconds,
        )
    except (ResponderConflictError, ResponderForbiddenError, ResponderNotFoundError) as exc:
        _raise_service_error(exc)
    incident_id = db.scalar(select(ResponderResponse.incident_id).where(ResponderResponse.id == response_id))
    if incident_id is not None:
        _schedule_event(
            background_tasks,
            publisher,
            "RESPONDER_ESCALATED",
            incident_id,
            {"response_id": str(response_id), "responder_user_id": str(current_user.id)},
        )
    return {"success": True, "message": "Responder assistance escalated", "data": page}
