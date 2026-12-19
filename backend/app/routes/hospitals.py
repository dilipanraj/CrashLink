"""Hospital directory, capability matching, and prealert routes."""

from datetime import UTC, datetime
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from ..config import Settings
from ..dependencies import get_app_settings, get_current_user, get_db
from ..models import User
from ..schemas import SuccessEnvelope
from ..schemas.hospitals import HospitalAvailabilityUpdate, PrealertCreate, PrealertStatusUpdate
from ..services.hospital_service import (
    HospitalConflictError,
    HospitalForbiddenError,
    HospitalNotFoundError,
    create_prealert,
    get_my_hospital,
    list_hospitals,
    list_my_prealerts,
    match_hospitals,
    update_availability,
    update_prealert_status,
)
from ..services.incident_service import IncidentForbiddenError, IncidentNotFoundError, get_incident_for_user


router = APIRouter(tags=["hospitals"])


def _raise_service_error(exc: Exception) -> None:
    if isinstance(exc, (HospitalNotFoundError, IncidentNotFoundError)):
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={"message": str(exc), "error_code": "HOSPITAL_NOT_FOUND"},
        )
    if isinstance(exc, (HospitalForbiddenError, IncidentForbiddenError)):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail={"message": str(exc), "error_code": "HOSPITAL_FORBIDDEN"},
        )
    raise HTTPException(
        status_code=status.HTTP_409_CONFLICT,
        detail={"message": str(exc), "error_code": "HOSPITAL_CONFLICT"},
    )


@router.get("/hospitals", response_model=SuccessEnvelope)
def directory(
    _current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    page = list_hospitals(db)
    return {"success": True, "message": "Hospitals returned", "data": page}


@router.get("/hospitals/nearby", response_model=SuccessEnvelope)
def nearby(
    incident_id: UUID = Query(...),
    capability: list[str] | None = Query(default=None),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_app_settings),
):
    try:
        incident = get_incident_for_user(db, current_user, incident_id)
        page = match_hospitals(
            db,
            incident,
            stale_seconds=settings.gps_stale_seconds,
            now=datetime.now(UTC),
            required_capabilities=set(capability or []),
        )
    except (HospitalConflictError, HospitalForbiddenError, HospitalNotFoundError, IncidentForbiddenError, IncidentNotFoundError) as exc:
        _raise_service_error(exc)
    return {"success": True, "message": "Nearby hospitals returned", "data": page}


@router.get("/hospitals/me", response_model=SuccessEnvelope)
def read_me(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    try:
        hospital = get_my_hospital(db, current_user)
    except (HospitalConflictError, HospitalForbiddenError, HospitalNotFoundError) as exc:
        _raise_service_error(exc)
    return {"success": True, "message": "Hospital profile returned", "data": hospital}


@router.patch("/hospitals/me/availability", response_model=SuccessEnvelope)
def change_availability(
    payload: HospitalAvailabilityUpdate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    try:
        hospital = update_availability(db, current_user, payload, now=datetime.now(UTC))
    except (HospitalConflictError, HospitalForbiddenError, HospitalNotFoundError) as exc:
        _raise_service_error(exc)
    return {"success": True, "message": "Hospital availability updated", "data": hospital}


@router.post("/hospitals/prealert", response_model=SuccessEnvelope, status_code=status.HTTP_201_CREATED)
def prealert(
    payload: PrealertCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    try:
        result = create_prealert(
            db,
            current_user,
            incident_id=payload.incident_id,
            hospital_id=payload.hospital_id,
            now=datetime.now(UTC),
        )
    except (HospitalConflictError, HospitalForbiddenError, HospitalNotFoundError, IncidentNotFoundError) as exc:
        _raise_service_error(exc)
    return {"success": True, "message": "Hospital prealert created", "data": result}


@router.get("/hospital-prealerts/me", response_model=SuccessEnvelope)
def my_prealerts(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    try:
        prealerts = list_my_prealerts(db, current_user)
    except (HospitalConflictError, HospitalForbiddenError, HospitalNotFoundError) as exc:
        _raise_service_error(exc)
    return {
        "success": True,
        "message": "Hospital prealerts returned",
        "data": {"items": prealerts, "total": len(prealerts)},
    }


@router.patch("/hospital-prealerts/{prealert_id}/status", response_model=SuccessEnvelope)
def change_prealert_status(
    prealert_id: UUID,
    payload: PrealertStatusUpdate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    try:
        result = update_prealert_status(
            db,
            current_user,
            prealert_id=prealert_id,
            target=payload.status,
            rejection_reason=payload.rejection_reason,
            now=datetime.now(UTC),
        )
    except (HospitalConflictError, HospitalForbiddenError, HospitalNotFoundError) as exc:
        _raise_service_error(exc)
    return {"success": True, "message": "Hospital prealert status updated", "data": result}
