"""Incident creation, lifecycle, GPS, and timeline routes."""

from uuid import UUID

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Query, Response, status
from sqlalchemy.orm import Session

from ..config import Settings
from ..dependencies import get_app_settings, get_current_user, get_db, get_event_publisher
from ..models import User
from ..schemas import IncidentCreate, IncidentLocationUpdate, SuccessEnvelope
from ..services.ai_service import run_assessment
from ..services.incident_service import (
    IncidentConflictError,
    IncidentForbiddenError,
    IncidentNotFoundError,
    StaleGPSUpdateError,
    LocationDisabledError,
    cancel_incident,
    confirm_incident,
    create_incident,
    get_incident_for_user,
    incident_to_read,
    list_incidents,
    list_timeline,
    resolve_incident,
    update_incident_location,
)
from ..services.ambulance_service import confirmed_scene
from ..services.matching import match_and_publish
from .websocket import make_incident_event


router = APIRouter(tags=["incidents"])


def _raise_service_error(exc: Exception) -> None:
    if isinstance(exc, IncidentNotFoundError):
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={"message": str(exc), "error_code": "INCIDENT_NOT_FOUND"},
        )
    if isinstance(exc, IncidentForbiddenError):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail={"message": str(exc), "error_code": "INCIDENT_FORBIDDEN"},
        )
    raise HTTPException(
        status_code=status.HTTP_409_CONFLICT,
        detail={"message": str(exc), "error_code": (
            "LOCATION_WRITE_DISABLED" if isinstance(exc, LocationDisabledError) else
            "GPS_STALE" if isinstance(exc, StaleGPSUpdateError) else "INCIDENT_CONFLICT")},
    )


def _incident_envelope(message: str, incident):
    return {"success": True, "message": message, "data": incident_to_read(incident)}


def _schedule_ai_assessment(background_tasks: BackgroundTasks, mutation, publisher) -> None:
    """Queue advisory inference only after the incident service committed ACTIVE."""

    if mutation.changed and mutation.incident.status == "ACTIVE":
        background_tasks.add_task(
            run_assessment,
            mutation.incident.id,
            mutation.incident.reported_by,
            publisher,
        )


def _schedule_realtime_event(background_tasks: BackgroundTasks, publisher, event_type: str, incident) -> None:
    background_tasks.add_task(
        publisher,
        make_incident_event(event_type, incident.id, {"status": incident.status}),
    )


@router.post("/incidents", response_model=SuccessEnvelope)
def create(
    payload: IncidentCreate,
    response: Response,
    background_tasks: BackgroundTasks,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_app_settings),
    publisher=Depends(get_event_publisher),
):
    try:
        mutation = create_incident(db, owner=current_user, payload=payload, settings=settings)
    except (IncidentConflictError, IncidentForbiddenError, IncidentNotFoundError) as exc:
        _raise_service_error(exc)
    if mutation.changed:
        _schedule_realtime_event(background_tasks, publisher, "INCIDENT_CREATED", mutation.incident)
    if mutation.incident.status == "ACTIVE" and confirmed_scene(mutation.incident):
        background_tasks.add_task(match_and_publish, mutation.incident.id, settings, publisher)
    _schedule_ai_assessment(background_tasks, mutation, publisher)
    response.status_code = status.HTTP_201_CREATED if mutation.created else status.HTTP_200_OK
    return _incident_envelope("Incident created" if mutation.created else "Incident already exists", mutation.incident)


@router.get("/incidents", response_model=SuccessEnvelope)
def list_all(
    limit: int = Query(default=20, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    page = list_incidents(db, user=current_user, limit=limit, offset=offset)
    return {"success": True, "message": "Incidents returned", "data": page}


@router.get("/incidents/{incident_id}", response_model=SuccessEnvelope)
def read(
    incident_id: UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    try:
        incident = get_incident_for_user(db, current_user, incident_id)
    except (IncidentConflictError, IncidentForbiddenError, IncidentNotFoundError) as exc:
        _raise_service_error(exc)
    return _incident_envelope("Incident returned", incident)


@router.post("/incidents/{incident_id}/confirm", response_model=SuccessEnvelope)
def confirm(
    incident_id: UUID,
    background_tasks: BackgroundTasks,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_app_settings),
    publisher=Depends(get_event_publisher),
):
    try:
        mutation = confirm_incident(db, user=current_user, incident_id=incident_id)
    except (IncidentConflictError, IncidentForbiddenError, IncidentNotFoundError) as exc:
        _raise_service_error(exc)
    if mutation.changed:
        _schedule_realtime_event(background_tasks, publisher, "INCIDENT_CONFIRMED", mutation.incident)
    if mutation.incident.status == "ACTIVE" and confirmed_scene(mutation.incident):
        background_tasks.add_task(match_and_publish, mutation.incident.id, settings, publisher)
    _schedule_ai_assessment(background_tasks, mutation, publisher)
    return _incident_envelope("Incident confirmed" if mutation.changed else "Incident already active", mutation.incident)


@router.post("/incidents/{incident_id}/cancel", response_model=SuccessEnvelope)
def cancel(
    incident_id: UUID,
    background_tasks: BackgroundTasks,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
    publisher=Depends(get_event_publisher),
):
    try:
        mutation = cancel_incident(db, user=current_user, incident_id=incident_id)
    except (IncidentConflictError, IncidentForbiddenError, IncidentNotFoundError) as exc:
        _raise_service_error(exc)
    if mutation.changed:
        _schedule_realtime_event(background_tasks, publisher, "INCIDENT_CANCELLED", mutation.incident)
    return _incident_envelope("Incident cancelled" if mutation.changed else "Incident already cancelled", mutation.incident)


@router.post("/incidents/{incident_id}/resolve", response_model=SuccessEnvelope)
def resolve(
    incident_id: UUID,
    background_tasks: BackgroundTasks,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
    publisher=Depends(get_event_publisher),
):
    try:
        mutation = resolve_incident(db, user=current_user, incident_id=incident_id)
    except (IncidentConflictError, IncidentForbiddenError, IncidentNotFoundError) as exc:
        _raise_service_error(exc)
    if mutation.changed:
        _schedule_realtime_event(background_tasks, publisher, "INCIDENT_RESOLVED", mutation.incident)
    return _incident_envelope("Incident resolved" if mutation.changed else "Incident already resolved", mutation.incident)


@router.patch("/incidents/{incident_id}/location", response_model=SuccessEnvelope)
def update_location(
    incident_id: UUID,
    payload: IncidentLocationUpdate,
    background_tasks: BackgroundTasks,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_app_settings),
    publisher=Depends(get_event_publisher),
):
    try:
        mutation = update_incident_location(
            db,
            user=current_user,
            incident_id=incident_id,
            payload=payload,
            gps_stale_seconds=settings.gps_stale_seconds,
        )
    except (IncidentConflictError, IncidentForbiddenError, IncidentNotFoundError) as exc:
        code = "GPS_STALE" if isinstance(exc, StaleGPSUpdateError) else "INCIDENT_CONFLICT"
        if isinstance(exc, IncidentNotFoundError):
            code = "INCIDENT_NOT_FOUND"
        elif isinstance(exc, IncidentForbiddenError):
            code = "INCIDENT_FORBIDDEN"
        status_code = (
            status.HTTP_404_NOT_FOUND
            if isinstance(exc, IncidentNotFoundError)
            else status.HTTP_403_FORBIDDEN
            if isinstance(exc, IncidentForbiddenError)
            else status.HTTP_409_CONFLICT
        )
        raise HTTPException(
            status_code=status_code,
            detail={"message": str(exc), "error_code": code},
        )
    if mutation.changed:
        _schedule_realtime_event(background_tasks, publisher, "VICTIM_LOCATION_UPDATED", mutation.incident)
    if mutation.incident.status == "ACTIVE" and confirmed_scene(mutation.incident):
        background_tasks.add_task(match_and_publish, mutation.incident.id, settings, publisher)
    return _incident_envelope("Incident location updated", mutation.incident)


@router.get("/incidents/{incident_id}/timeline", response_model=SuccessEnvelope)
def timeline(
    incident_id: UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    try:
        events = list_timeline(db, user=current_user, incident_id=incident_id)
    except (IncidentConflictError, IncidentForbiddenError, IncidentNotFoundError) as exc:
        _raise_service_error(exc)
    return {"success": True, "message": "Incident timeline returned", "data": {"items": events}}

