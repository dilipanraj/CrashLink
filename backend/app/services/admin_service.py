"""Admin-only monitoring, verification, and audited incident overrides."""

from __future__ import annotations

from datetime import UTC, datetime
from typing import Any
from uuid import UUID, uuid4

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from ..models import (
    AuditLog,
    Hospital,
    HospitalAvailability,
    HospitalPrealert,
    Incident,
    IncidentEvent,
    Responder,
    ResponderResponse,
    User,
)
from ..schemas.admin import AdminAuditLogRead, AdminPage, AdminUserRead
from ..schemas.enums import IncidentStatus, ResponderVerificationStatus, UserRole
from ..services.incident_service import IncidentNotFoundError, incident_to_read


class AdminForbiddenError(PermissionError):
    pass


class AdminNotFoundError(LookupError):
    pass


class AdminConflictError(RuntimeError):
    pass


def require_admin(user: User) -> User:
    if user.role != UserRole.ADMIN.value:
        raise AdminForbiddenError("ADMIN role required")
    return user


def _commit(db: Session) -> None:
    try:
        db.commit()
    except Exception:
        db.rollback()
        raise


def _responder_read(responder: Responder) -> dict[str, Any]:
    return {
        "id": str(responder.id),
        "user_id": str(responder.user_id),
        "skills": responder.skills or [],
        "verification_status": responder.verification_status,
        "is_available": responder.is_available,
        "latitude": responder.latitude,
        "longitude": responder.longitude,
        "location_updated_at": responder.location_updated_at,
    }


def _capacity_read(hospital: Hospital, availability: HospitalAvailability | None) -> dict[str, Any]:
    return {
        "hospital_id": str(hospital.id),
        "name": hospital.name,
        "is_active": hospital.is_active,
        "demo_mode": hospital.demo_mode,
        "emergency_beds_available": availability.emergency_beds_available if availability else 0,
        "icu_beds_available": availability.icu_beds_available if availability else 0,
        "trauma_team_available": availability.trauma_team_available if availability else False,
        "ct_scan_available": availability.ct_scan_available if availability else False,
        "blood_bank_available": availability.blood_bank_available if availability else False,
        "accepting_patients": availability.accepting_patients if availability else False,
        "updated_at": availability.updated_at if availability else None,
    }


def _escalation_read(response: ResponderResponse, incident: Incident) -> dict[str, Any]:
    return {
        "response_id": str(response.id),
        "incident_id": str(incident.id),
        "incident_code": incident.incident_code,
        "responder_id": str(response.responder_id),
        "status": response.status,
        "updated_at": response.updated_at,
    }


def overview(db: Session, user: User, *, limit: int = 20, offset: int = 0) -> dict[str, Any]:
    require_admin(user)
    active_incidents = db.scalars(
        select(Incident)
        .where(Incident.status == IncidentStatus.ACTIVE.value)
        .order_by(Incident.created_at.desc(), Incident.id.desc())
        .limit(limit)
        .offset(offset)
    ).all()
    total_active = int(
        db.scalar(select(func.count()).select_from(Incident).where(Incident.status == IncidentStatus.ACTIVE.value))
        or 0
    )
    escalation_rows = db.execute(
        select(ResponderResponse, Incident)
        .join(Incident, Incident.id == ResponderResponse.incident_id)
        .where(
            ResponderResponse.status == "NEED_MORE_HELP",
            Incident.status == IncidentStatus.ACTIVE.value,
        )
        .order_by(ResponderResponse.updated_at.desc(), ResponderResponse.id.desc())
        .limit(limit)
        .offset(offset)
    ).all()
    responders = db.scalars(
        select(Responder).order_by(Responder.created_at.desc(), Responder.id.desc()).limit(limit).offset(offset)
    ).all()
    capacity_rows = db.execute(
        select(Hospital, HospitalAvailability)
        .outerjoin(HospitalAvailability, HospitalAvailability.hospital_id == Hospital.id)
        .where(Hospital.is_active.is_(True), Hospital.demo_mode.is_(True))
        .order_by(Hospital.name, Hospital.id)
        .limit(limit)
        .offset(offset)
    ).all()
    return {
        "active_incidents": {
            "items": [incident_to_read(incident) for incident in active_incidents],
            "total": total_active,
            "limit": limit,
            "offset": offset,
        },
        "escalations": [_escalation_read(response, incident) for response, incident in escalation_rows],
        "responders": [_responder_read(responder) for responder in responders],
        "hospital_capacity": [_capacity_read(hospital, availability) for hospital, availability in capacity_rows],
    }


def list_users(db: Session, user: User, *, limit: int, offset: int) -> AdminPage:
    require_admin(user)
    total = int(db.scalar(select(func.count()).select_from(User)) or 0)
    users = db.scalars(
        select(User).order_by(User.created_at.desc(), User.id.desc()).limit(limit).offset(offset)
    ).all()
    return AdminPage(
        items=[
            AdminUserRead(
                id=str(item.id),
                full_name=item.full_name,
                email=item.email,
                role=item.role,
                is_active=item.is_active,
                created_at=item.created_at,
            )
            for item in users
        ],
        total=total,
        limit=limit,
        offset=offset,
    )


def verify_responder(
    db: Session,
    user: User,
    responder_id: UUID,
    verification_status: ResponderVerificationStatus,
    *,
    now: datetime | None = None,
) -> dict[str, Any]:
    require_admin(user)
    responder = db.scalar(select(Responder).where(Responder.id == responder_id))
    if responder is None:
        raise AdminNotFoundError("Responder not found")
    target = verification_status.value
    previous = responder.verification_status
    responder.verification_status = target
    if target != ResponderVerificationStatus.DEMO_VERIFIED.value:
        responder.is_available = False
        responder.latitude = None
        responder.longitude = None
        responder.location_updated_at = None
    timestamp = now or datetime.now(UTC)
    db.add(
        AuditLog(
            id=uuid4(),
            actor_user_id=user.id,
            action="RESPONDER_VERIFICATION_UPDATED",
            entity_type="RESPONDER",
            entity_id=responder.id,
            audit_metadata={"previous_status": previous, "verification_status": target},
            created_at=timestamp,
        )
    )
    _commit(db)
    return _responder_read(responder)


def override_incident_status(
    db: Session,
    user: User,
    incident_id: UUID,
    target_status: IncidentStatus,
    *,
    reason: str | None = None,
    now: datetime | None = None,
) -> Any:
    require_admin(user)
    incident = db.scalar(select(Incident).where(Incident.id == incident_id))
    if incident is None:
        raise IncidentNotFoundError("Incident not found")
    target = target_status.value
    if incident.status == target:
        return incident_to_read(incident)
    timestamp = now or datetime.now(UTC)
    previous = incident.status
    incident.status = target
    incident.updated_at = timestamp
    if target == IncidentStatus.ACTIVE.value and incident.confirmed_at is None:
        incident.confirmed_at = timestamp
    if target == IncidentStatus.RESOLVED.value:
        incident.resolved_at = timestamp
    if target in {IncidentStatus.CANCELLED.value, IncidentStatus.RESOLVED.value}:
        _cancel_pending_work(db, incident.id, timestamp)
    event_type = {
        IncidentStatus.ACTIVE.value: "INCIDENT_CONFIRMED",
        IncidentStatus.CANCELLED.value: "INCIDENT_CANCELLED",
        IncidentStatus.RESOLVED.value: "INCIDENT_RESOLVED",
    }.get(target, "INCIDENT_STATUS_OVERRIDDEN")
    metadata = {
        "previous_status": previous,
        "status": target,
        "admin_override": True,
        "reason": reason,
        "exact_location_access_revoked": target in {"CANCELLED", "RESOLVED"},
    }
    db.add(
        IncidentEvent(
            id=uuid4(),
            incident_id=incident.id,
            actor_user_id=user.id,
            event_type=event_type,
            message=f"Admin changed incident status to {target}",
            event_metadata=metadata,
            created_at=timestamp,
        )
    )
    db.add(
        AuditLog(
            id=uuid4(),
            actor_user_id=user.id,
            action="ADMIN_INCIDENT_STATUS_OVERRIDE",
            entity_type="INCIDENT",
            entity_id=incident.id,
            audit_metadata=metadata,
            created_at=timestamp,
        )
    )
    _commit(db)
    return incident_to_read(incident)


def _cancel_pending_work(db: Session, incident_id: UUID, now: datetime) -> None:
    responses = db.scalars(
        select(ResponderResponse).where(
            ResponderResponse.incident_id == incident_id,
            ResponderResponse.status == "INVITED",
        )
    ).all()
    for response in responses:
        response.status = "CANCELLED"
        response.updated_at = now
    prealerts = db.scalars(
        select(HospitalPrealert).where(
            HospitalPrealert.incident_id == incident_id,
            HospitalPrealert.status == "PENDING",
        )
    ).all()
    for prealert in prealerts:
        prealert.status = "CANCELLED"
        prealert.updated_at = now


def list_audit_logs(db: Session, user: User, *, limit: int, offset: int) -> AdminPage:
    require_admin(user)
    total = int(db.scalar(select(func.count()).select_from(AuditLog)) or 0)
    logs = db.scalars(
        select(AuditLog).order_by(AuditLog.created_at.desc(), AuditLog.id.desc()).limit(limit).offset(offset)
    ).all()
    items = [
        AdminAuditLogRead(
            id=str(log.id),
            actor_user_id=str(log.actor_user_id) if log.actor_user_id else None,
            action=log.action,
            entity_type=log.entity_type,
            entity_id=str(log.entity_id) if log.entity_id else None,
            metadata=log.audit_metadata or {},
            created_at=log.created_at,
        )
        for log in logs
    ]
    return AdminPage(items=items, total=total, limit=limit, offset=offset)
