"""ADMIN-only monitoring, audit, and demo-control routes."""

from datetime import UTC, datetime
from uuid import UUID

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from ..config import Settings
from ..dependencies import get_app_settings, get_current_user, get_db, get_event_publisher
from ..models import User
from ..schemas import (
    AdminIncidentStatusUpdate,
    AdminResponderVerificationUpdate,
    SuccessEnvelope,
)
from ..services.admin_service import (
    AdminConflictError,
    AdminForbiddenError,
    AdminNotFoundError,
    list_audit_logs,
    list_users,
    override_incident_status,
    overview,
    verify_responder,
)
from ..services.incident_service import IncidentNotFoundError, get_incident_for_user
from ..services.ambulance_service import confirmed_scene
from ..services.matching import match_and_publish
from ..services.ai_service import run_assessment


router = APIRouter(tags=["admin"])


def require_admin(current_user: User = Depends(get_current_user)) -> User:
    if current_user.role != "ADMIN":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail={"message": "ADMIN role required", "error_code": "ADMIN_FORBIDDEN"},
        )
    return current_user


def _raise_service_error(exc: Exception) -> None:
    if isinstance(exc, (AdminNotFoundError, IncidentNotFoundError)):
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={"message": str(exc), "error_code": "ADMIN_NOT_FOUND"},
        )
    if isinstance(exc, AdminForbiddenError):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail={"message": str(exc), "error_code": "ADMIN_FORBIDDEN"},
        )
    raise HTTPException(
        status_code=status.HTTP_409_CONFLICT,
        detail={"message": str(exc), "error_code": "ADMIN_CONFLICT"},
    )


def _schedule_event(background_tasks: BackgroundTasks, publisher, event_type: str, incident_id: UUID, data=None):
    background_tasks.add_task(
        publisher,
        {
            "event": event_type,
            "incident_id": str(incident_id),
            "timestamp": datetime.now(UTC).isoformat().replace("+00:00", "Z"),
            "data": data or {},
        },
    )


@router.get("/admin/overview", response_model=SuccessEnvelope)
def admin_overview(
    limit: int = Query(default=20, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    current_user: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    try:
        data = overview(db, current_user, limit=limit, offset=offset)
    except (AdminConflictError, AdminForbiddenError, AdminNotFoundError) as exc:
        _raise_service_error(exc)
    return {"success": True, "message": "Admin overview returned", "data": data}


@router.get("/admin/users", response_model=SuccessEnvelope)
def users(
    limit: int = Query(default=20, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    current_user: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    try:
        data = list_users(db, current_user, limit=limit, offset=offset)
    except (AdminConflictError, AdminForbiddenError, AdminNotFoundError) as exc:
        _raise_service_error(exc)
    return {"success": True, "message": "Admin users returned", "data": data}


@router.patch("/admin/responders/{responder_id}/verification", response_model=SuccessEnvelope)
def responder_verification(
    responder_id: UUID,
    payload: AdminResponderVerificationUpdate,
    current_user: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    try:
        data = verify_responder(
            db,
            current_user,
            responder_id,
            payload.verification_status,
            now=datetime.now(UTC),
        )
    except (AdminConflictError, AdminForbiddenError, AdminNotFoundError) as exc:
        _raise_service_error(exc)
    return {"success": True, "message": "Responder verification updated", "data": data}


@router.patch("/admin/incidents/{incident_id}/status", response_model=SuccessEnvelope)
def incident_status_override(
    incident_id: UUID,
    payload: AdminIncidentStatusUpdate,
    background_tasks: BackgroundTasks,
    current_user: User = Depends(require_admin),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_app_settings),
    publisher=Depends(get_event_publisher),
):
    try:
        incident = get_incident_for_user(db, current_user, incident_id, lock=True)
        previous_status = incident.status
        data = override_incident_status(
            db,
            current_user,
            incident_id,
            payload.status,
            reason=payload.reason,
            now=datetime.now(UTC),
        )
    except (AdminConflictError, AdminForbiddenError, AdminNotFoundError, IncidentNotFoundError) as exc:
        _raise_service_error(exc)
    if previous_status != data.status.value:
        event = {
            "ACTIVE": "INCIDENT_CONFIRMED",
            "CANCELLED": "INCIDENT_CANCELLED",
            "RESOLVED": "INCIDENT_RESOLVED",
        }[data.status.value]
        _schedule_event(background_tasks, publisher, event, incident_id, {"admin_override": True})
    if data.status.value == "ACTIVE":
        if confirmed_scene(incident):
            background_tasks.add_task(match_and_publish, incident.id, settings, publisher)
        if previous_status != "ACTIVE":
            background_tasks.add_task(run_assessment, incident.id, incident.reported_by, publisher)
    return {"success": True, "message": "Incident status overridden", "data": data}


@router.get("/admin/audit-logs", response_model=SuccessEnvelope)
def audit_logs(
    limit: int = Query(default=20, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    current_user: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    try:
        data = list_audit_logs(db, current_user, limit=limit, offset=offset)
    except (AdminConflictError, AdminForbiddenError, AdminNotFoundError) as exc:
        _raise_service_error(exc)
    return {"success": True, "message": "Admin audit logs returned", "data": data}
