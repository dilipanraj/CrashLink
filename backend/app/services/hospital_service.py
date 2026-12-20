"""Hospital matching, staff availability, and prealert workflow."""

from __future__ import annotations

from datetime import UTC, datetime, timedelta
from uuid import UUID, uuid4

from sqlalchemy import select
from sqlalchemy.orm import Session

from .ambulance_service import confirmed_scene
from ..models import AuditLog, Hospital, HospitalAvailability, HospitalPrealert, Incident, IncidentEvent, User
from ..schemas.enums import HospitalPrealertStatus, UserRole
from ..schemas.hospitals import (
    HospitalAvailabilityRead,
    HospitalAvailabilityUpdate,
    HospitalMatchPage,
    HospitalMatchRead,
    HospitalPage,
    HospitalRead,
    PrealertRead,
)
from ..utils.geo import haversine_km
from .incident_service import IncidentNotFoundError


class HospitalNotFoundError(LookupError):
    pass


class HospitalForbiddenError(PermissionError):
    pass


class HospitalConflictError(RuntimeError):
    pass


class HospitalLocationRequired(HospitalConflictError):
    pass


def require_scene(incident):
    if incident.status != "ACTIVE" or not incident.demo_mode or incident.is_synthetic:
        raise HospitalConflictError("Only active demonstration incidents can coordinate hospitals")
    if not confirmed_scene(incident):
        raise HospitalLocationRequired("A confirmed incident location is required")


def _commit(db: Session) -> None:
    try:
        db.commit()
    except Exception:
        db.rollback()
        raise


def _fresh(updated_at: datetime | None, now: datetime, stale_seconds: int) -> bool:
    if updated_at is None or updated_at.tzinfo is None:
        return False
    age = now - updated_at.astimezone(UTC)
    return timedelta(0) <= age <= timedelta(seconds=stale_seconds)


def _availability_read(availability: HospitalAvailability | None) -> HospitalAvailabilityRead | None:
    if availability is None:
        return None
    return HospitalAvailabilityRead(
        emergency_beds_available=availability.emergency_beds_available,
        icu_beds_available=availability.icu_beds_available,
        trauma_team_available=availability.trauma_team_available,
        ct_scan_available=availability.ct_scan_available,
        blood_bank_available=availability.blood_bank_available,
        accepting_patients=availability.accepting_patients,
        updated_at=availability.updated_at,
    )


def hospital_to_read(hospital: Hospital, availability: HospitalAvailability | None = None) -> HospitalRead:
    availability = availability if availability is not None else hospital.availability
    return HospitalRead(
        id=str(hospital.id),
        staff_user_id=str(hospital.staff_user_id) if hospital.staff_user_id else None,
        name=hospital.name,
        address=hospital.address,
        phone=hospital.phone,
        latitude=hospital.latitude,
        longitude=hospital.longitude,
        capabilities=hospital.capabilities or [],
        is_active=hospital.is_active,
        demo_mode=hospital.demo_mode,
        availability=_availability_read(availability),
    )


def _rows(db: Session, *, active_only: bool = True) -> list[tuple[Hospital, HospitalAvailability | None]]:
    statement = select(Hospital, HospitalAvailability).outerjoin(
        HospitalAvailability,
        HospitalAvailability.hospital_id == Hospital.id,
    )
    if active_only:
        statement = statement.where(Hospital.is_active.is_(True), Hospital.demo_mode.is_(True))
    execute = getattr(db, "execute", None)
    if execute is not None:
        return list(execute(statement).all())
    hospitals = db.scalars(select(Hospital)).all()
    return [(hospital, hospital.availability) for hospital in hospitals]


def list_hospitals(db: Session) -> HospitalPage:
    rows = _rows(db)
    return HospitalPage(items=[hospital_to_read(hospital, availability) for hospital, availability in rows], total=len(rows))


def match_hospitals(
    db: Session,
    incident: Incident,
    *,
    stale_seconds: int,
    now: datetime,
    required_capabilities: set[str] | None = None,
) -> HospitalMatchPage:
    require_scene(incident)
    required = required_capabilities or set()
    results: list[HospitalMatchRead] = []
    for hospital, availability in _rows(db):
        if availability is None or not availability.accepting_patients:
            continue
        if availability.emergency_beds_available <= 0:
            continue
        if not _fresh(availability.updated_at, now, stale_seconds):
            continue
        capabilities = set(hospital.capabilities or [])
        if not required.issubset(capabilities):
            continue
        distance = haversine_km(
            incident.latitude,
            incident.longitude,
            hospital.latitude,
            hospital.longitude,
        )
        reasons = ["ACTIVE demo hospital", "accepting patients", "emergency bed available", "fresh availability"]
        if required:
            reasons.append("required capabilities available")
        results.append(
            HospitalMatchRead(
                **hospital_to_read(hospital, availability).model_dump(),
                distance_km=distance,
                match_reasons=reasons,
            )
        )
    results.sort(key=lambda item: (item.distance_km, item.id))
    return HospitalMatchPage(items=results, total=len(results))


def _staff_hospital(db: Session, user: User) -> tuple[Hospital, HospitalAvailability | None]:
    if user.role != UserRole.HOSPITAL_STAFF.value:
        raise HospitalForbiddenError("Hospital staff role required")
    hospital = db.scalar(select(Hospital).where(Hospital.staff_user_id == user.id))
    if hospital is None:
        raise HospitalNotFoundError("Hospital profile not found")
    availability = db.scalar(select(HospitalAvailability).where(HospitalAvailability.hospital_id == hospital.id))
    return hospital, availability


def get_my_hospital(db: Session, user: User) -> HospitalRead:
    hospital, availability = _staff_hospital(db, user)
    return hospital_to_read(hospital, availability)


def update_availability(
    db: Session,
    user: User,
    payload: HospitalAvailabilityUpdate,
    *,
    now: datetime,
) -> HospitalRead:
    hospital, availability = _staff_hospital(db, user)
    if availability is None:
        availability = HospitalAvailability(
            id=uuid4(),
            hospital_id=hospital.id,
            emergency_beds_available=0,
            icu_beds_available=0,
            trauma_team_available=False,
            ct_scan_available=False,
            blood_bank_available=False,
            accepting_patients=False,
            updated_at=now,
        )
        db.add(availability)
    updates = payload.model_dump(exclude_unset=True)
    for field, value in updates.items():
        setattr(availability, field, value)
    availability.updated_at = now
    _commit(db)
    return hospital_to_read(hospital, availability)


def _event(incident_id: UUID, actor_id: UUID, event_type: str, message: str, now: datetime, metadata=None):
    return IncidentEvent(
        id=uuid4(),
        incident_id=incident_id,
        actor_user_id=actor_id,
        event_type=event_type,
        message=message,
        event_metadata=metadata or {},
        created_at=now,
    )


def _audit(incident_id: UUID, actor_id: UUID, action: str, now: datetime, metadata=None):
    return AuditLog(
        id=uuid4(),
        actor_user_id=actor_id,
        action=action,
        entity_type="HOSPITAL_PREALERT",
        entity_id=incident_id,
        audit_metadata=metadata or {},
        created_at=now,
    )


def _prealert_read(prealert: HospitalPrealert) -> PrealertRead:
    return PrealertRead(
        id=str(prealert.id),
        incident_id=str(prealert.incident_id),
        hospital_id=str(prealert.hospital_id),
        status=prealert.status,
        emergency_summary=prealert.emergency_summary,
        estimated_arrival_at=prealert.estimated_arrival_at,
        rejection_reason=prealert.rejection_reason,
        created_at=prealert.created_at,
        responded_at=prealert.responded_at,
        updated_at=prealert.updated_at,
    )


def create_prealert(
    db: Session,
    user: User,
    *,
    incident_id: UUID,
    hospital_id: UUID,
    now: datetime,
) -> PrealertRead:
    incident = db.scalar(select(Incident).where(Incident.id == incident_id).with_for_update().execution_options(populate_existing=True))
    if incident is None:
        raise IncidentNotFoundError("Incident not found")
    hospital = db.scalar(select(Hospital).where(Hospital.id == hospital_id))
    if hospital is None:
        raise HospitalNotFoundError("Hospital not found")
    if not hospital.is_active or not hospital.demo_mode:
        raise HospitalConflictError("Only active demo hospitals can receive a prealert")
    if user.role == UserRole.HOSPITAL_STAFF.value:
        if hospital.staff_user_id != user.id:
            raise HospitalForbiddenError("Only the assigned hospital staff can receive this prealert")
    elif user.role != UserRole.ADMIN.value:
        if user.id not in {incident.reported_by, incident.victim_user_id}:
            raise HospitalForbiddenError("Incident ownership is required to create a prealert")
    require_scene(incident)
    existing = db.scalar(
        select(HospitalPrealert).where(
            HospitalPrealert.incident_id == incident_id,
            HospitalPrealert.hospital_id == hospital_id,
            HospitalPrealert.status.in_(["PENDING", "ACCEPTED"]),
        )
    )
    if existing is not None:
        return _prealert_read(existing)
    summary = incident.description or f"{incident.incident_type} incident; advisory urgency {incident.severity_level}."
    prealert = HospitalPrealert(
        id=uuid4(),
        incident_id=incident_id,
        hospital_id=hospital_id,
        status=HospitalPrealertStatus.PENDING.value,
        emergency_summary=summary,
        created_at=now,
        updated_at=now,
    )
    db.add(prealert)
    db.add(_event(incident_id, user.id, "HOSPITAL_PREALERT_CREATED", "Hospital prealert created", now, {"hospital_id": str(hospital_id)}))
    db.add(_audit(incident_id, user.id, "HOSPITAL_PREALERT_CREATED", now, {"hospital_id": str(hospital_id)}))
    _commit(db)
    return _prealert_read(prealert)


def list_my_prealerts(db: Session, user: User) -> list[PrealertRead]:
    hospital, _availability = _staff_hospital(db, user)
    prealerts = db.scalars(
        select(HospitalPrealert)
        .where(HospitalPrealert.hospital_id == hospital.id)
        .order_by(HospitalPrealert.created_at.desc(), HospitalPrealert.id.desc())
    ).all()
    return [_prealert_read(prealert) for prealert in prealerts]


def update_prealert_status(
    db: Session,
    user: User,
    *,
    prealert_id: UUID,
    target: HospitalPrealertStatus,
    rejection_reason: str | None,
    now: datetime,
) -> PrealertRead:
    hospital, _availability = _staff_hospital(db, user)
    prealert = db.scalar(select(HospitalPrealert).where(HospitalPrealert.id == prealert_id))
    if prealert is None:
        raise HospitalNotFoundError("Hospital prealert not found")
    if prealert.hospital_id != hospital.id:
        raise HospitalForbiddenError("Prealert is assigned to another hospital")
    rejection_reason = rejection_reason.strip() if rejection_reason else None
    if isinstance(db, Session):
        incident = db.scalar(select(Incident).where(Incident.id == prealert.incident_id)
                             .with_for_update().execution_options(populate_existing=True))
        db.refresh(prealert)
        if incident.status != "ACTIVE" or incident.is_synthetic or not incident.demo_mode:
            raise HospitalConflictError("Only active demonstration incidents can coordinate hospitals")
        if target == HospitalPrealertStatus.ACCEPTED and prealert.status == "PENDING":
            accepted = db.scalar(select(HospitalPrealert.id).where(
                HospitalPrealert.incident_id == incident.id,
                HospitalPrealert.id != prealert.id,
                HospitalPrealert.status.in_(["ACCEPTED", "PATIENT_ARRIVED"]),
            ).limit(1))
            if accepted is not None:
                raise HospitalConflictError("Another hospital already accepted this incident")
    if target == HospitalPrealertStatus.REJECTED and not rejection_reason:
        raise HospitalConflictError("A rejection reason is required")
    if target == HospitalPrealertStatus.ACCEPTED and prealert.status != HospitalPrealertStatus.PENDING.value:
        if prealert.status == target.value:
            return _prealert_read(prealert)
        raise HospitalConflictError("Only a pending prealert can be accepted")
    if target == HospitalPrealertStatus.REJECTED and prealert.status != HospitalPrealertStatus.PENDING.value:
        if prealert.status == target.value:
            return _prealert_read(prealert)
        raise HospitalConflictError("Only a pending prealert can be rejected")
    if target == HospitalPrealertStatus.PATIENT_ARRIVED and prealert.status != HospitalPrealertStatus.ACCEPTED.value:
        if prealert.status == target.value:
            return _prealert_read(prealert)
        raise HospitalConflictError("Only an accepted prealert can mark patient arrival")

    if target == HospitalPrealertStatus.CANCELLED or target == HospitalPrealertStatus.PENDING:
        raise HospitalConflictError("Unsupported hospital transition")
    prealert.status = target.value
    prealert.rejection_reason = rejection_reason if target == HospitalPrealertStatus.REJECTED else None
    prealert.responded_at = now
    prealert.updated_at = now
    event_type = {
        HospitalPrealertStatus.ACCEPTED: "HOSPITAL_ACCEPTED",
        HospitalPrealertStatus.REJECTED: "HOSPITAL_REJECTED",
        HospitalPrealertStatus.PATIENT_ARRIVED: "PATIENT_ARRIVED",
    }[target]
    db.add(_event(prealert.incident_id, user.id, event_type, f"Hospital prealert status changed to {target.value}", now, {"hospital_id": str(hospital.id)}))
    db.add(_audit(prealert.incident_id, user.id, event_type, now, {"hospital_id": str(hospital.id), "status": target.value}))
    _commit(db)
    return _prealert_read(prealert)

