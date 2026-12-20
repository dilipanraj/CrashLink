"""Incident transaction and authorization services."""

from __future__ import annotations

import logging
from hashlib import sha256
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from typing import Any, Callable
from uuid import UUID, uuid4

from sqlalchemy import func, or_, select, text
from sqlalchemy.orm import Session

from ..config import Settings
from ..models import (
    AuditLog,
    HospitalPrealert,
    Incident,
    IncidentEvent,
    IncidentLocation,
    ResponderResponse,
    User,
)
from ..schemas.enums import IncidentSource, IncidentStatus, UserRole
from ..schemas.incidents import (
    IncidentCreate,
    IncidentEventRead,
    IncidentLocationUpdate,
    IncidentPage,
    IncidentRead,
)
from .ambulance_service import AmbulanceService
from .alert_service import create_incident_alerts
from .severity_engine import assess_severity


logger = logging.getLogger(__name__)


class IncidentNotFoundError(LookupError):
    pass


class IncidentForbiddenError(PermissionError):
    pass


class IncidentConflictError(RuntimeError):
    pass


class LocationDisabledError(IncidentConflictError):
    pass


def validate_capture(recorded_at, source, now, stale_seconds):
    if recorded_at is None:
        return
    if recorded_at > now + timedelta(minutes=5):
        raise IncidentConflictError("Capture timestamp is too far in the future")
    if source in {None, "GPS"} and now - recorded_at > timedelta(seconds=stale_seconds):
        raise StaleGPSUpdateError("GPS update is stale")


class StaleGPSUpdateError(IncidentConflictError):
    pass


@dataclass(frozen=True)
class IncidentMutation:
    incident: Incident
    changed: bool
    created: bool = False


PostCommitHook = Callable[[UUID, str], None]
_POST_COMMIT_HOOKS: list[PostCommitHook] = []


def register_post_commit_hook(hook: PostCommitHook) -> None:
    """Register an integration hook for reservation release or WS publication."""

    if hook not in _POST_COMMIT_HOOKS:
        _POST_COMMIT_HOOKS.append(hook)


def _run_post_commit_hooks(db: Session, incident_id: UUID, event_type: str) -> None:
    hooks = list(_POST_COMMIT_HOOKS)
    session_hooks = getattr(db, "info", {}).get("incident_post_commit_hooks", [])
    hooks.extend(session_hooks)
    for hook in hooks:
        try:
            hook(incident_id, event_type)
        except Exception:
            logger.exception("Incident post-commit hook failed", extra={"event_type": event_type})


def _flush(db: Session) -> None:
    flush = getattr(db, "flush", None)
    if flush is not None:
        flush()


def _commit(db: Session) -> None:
    try:
        db.commit()
    except Exception:
        db.rollback()
        raise


def _event(
    incident: Incident,
    *,
    event_type: str,
    message: str,
    actor_user_id: UUID | None,
    metadata: dict[str, Any] | None = None,
    now: datetime,
) -> IncidentEvent:
    return IncidentEvent(
        id=uuid4(),
        incident_id=incident.id,
        actor_user_id=actor_user_id,
        event_type=event_type,
        message=message,
        event_metadata=metadata or {},
        created_at=now,
    )


def _audit(
    incident: Incident,
    *,
    action: str,
    actor_user_id: UUID | None,
    metadata: dict[str, Any] | None,
    now: datetime,
) -> AuditLog:
    return AuditLog(
        id=uuid4(),
        actor_user_id=actor_user_id,
        action=action,
        entity_type="INCIDENT",
        entity_id=incident.id,
        audit_metadata=metadata or {},
        created_at=now,
    )


def _incident_scope(user: User):
    if user.role == UserRole.ADMIN.value:
        return None
    return or_(Incident.reported_by == user.id, Incident.victim_user_id == user.id)


def get_incident_for_user(db: Session, user: User, incident_id: UUID, *, lock=False) -> Incident:
    stmt = select(Incident).where(Incident.id == incident_id)
    incident = db.scalar(stmt.with_for_update().execution_options(populate_existing=True) if lock else stmt)
    if incident is None:
        raise IncidentNotFoundError("Incident not found")
    if user.role != UserRole.ADMIN.value and user.id not in {
        incident.reported_by,
        incident.victim_user_id,
    }:
        raise IncidentForbiddenError("Incident access is not authorized")
    return incident


def incident_to_read(incident: Incident) -> IncidentRead:
    return IncidentRead(
        id=str(incident.id),
        incident_code=incident.incident_code,
        reported_by=str(incident.reported_by),
        victim_user_id=str(incident.victim_user_id) if incident.victim_user_id else None,
        incident_type=incident.incident_type,
        source=incident.source,
        latitude=incident.latitude,
        longitude=incident.longitude,
        gps_accuracy=incident.gps_accuracy,
        location_source=incident.location_source or "LEGACY",
        recorded_at=incident.location_recorded_at,
        location_name=incident.location_name,
        landmark=incident.landmark,
        description=incident.description,
        reported_victim_count=incident.reported_victim_count,
        severity_score=incident.severity_score,
        severity_level=incident.severity_level or "UNKNOWN",
        severity_reasons=incident.severity_reasons or [],
        sensor_summary=incident.sensor_summary,
        status=incident.status,
        demo_mode=incident.demo_mode,
        is_synthetic=incident.is_synthetic,
        idempotency_key=incident.idempotency_key,
        detected_at=incident.detected_at,
        confirmed_at=incident.confirmed_at,
        resolved_at=incident.resolved_at,
        created_at=incident.created_at,
        updated_at=incident.updated_at,
    )


def event_to_read(event: IncidentEvent) -> IncidentEventRead:
    return IncidentEventRead(
        id=str(event.id),
        incident_id=str(event.incident_id),
        actor_user_id=str(event.actor_user_id) if event.actor_user_id else None,
        event_type=event.event_type,
        message=event.message,
        metadata=event.event_metadata or {},
        created_at=event.created_at,
    )


def create_incident(
    db: Session,
    *,
    owner: User,
    payload: IncidentCreate,
    settings: Settings | None = None,
    now: datetime | None = None,
) -> IncidentMutation:
    """Create an idempotent incident using the canonical Incident model."""

    # Serialize creation for one key across PostgreSQL workers.
    if isinstance(db, Session) and db.get_bind().dialect.name == "postgresql":
        db.execute(text("SELECT pg_advisory_xact_lock(hashtextextended(:key, 0))"),
                   {"key": "crashlink:incident:" + payload.idempotency_key})
    fingerprint = sha256(payload.model_dump_json(exclude={"demo_mode"}).encode()).hexdigest()
    existing = db.scalar(
        select(Incident).where(Incident.idempotency_key == payload.idempotency_key)
    )
    if existing is not None:
        if existing.reported_by != owner.id:
            raise IncidentConflictError("Idempotency key belongs to another user")
        if isinstance(db, Session):
            audit = db.scalar(select(AuditLog).where(
                AuditLog.entity_id == existing.id, AuditLog.action == "INCIDENT_CREATED"
            ))
            original = (audit.audit_metadata or {}).get("request_fingerprint") if audit else None
            if original and original != fingerprint:
                raise IncidentConflictError("Idempotency key already used for different input")
            _commit(db)
        return IncidentMutation(existing, changed=False, created=False)

    timestamp = now or datetime.now(UTC)
    if payload.location_source == "UNAVAILABLE" and not (settings and settings.allow_unknown_incident_location):
        raise LocationDisabledError("Unknown-location submissions are disabled")
    validate_capture(payload.recorded_at, payload.location_source, timestamp,
                     settings.gps_stale_seconds if settings else 60)
    source = payload.source.value
    active = source in {
        IncidentSource.MANUAL_SOS.value,
        IncidentSource.WITNESS_REPORT.value,
    }
    severity = assess_severity(
        source=payload.source,
        incident_type=payload.incident_type.value,
        description=payload.description,
        reported_victim_count=payload.reported_victim_count,
        sensor_summary=payload.sensor_summary,
    )
    incident_id = uuid4()
    incident = Incident(
        id=incident_id,
        incident_code=f"CL-{timestamp.year}-{incident_id.hex[:12].upper()}",
        reported_by=owner.id,
        victim_user_id=None if source == IncidentSource.WITNESS_REPORT.value else owner.id,
        incident_type=payload.incident_type.value,
        source=source,
        latitude=payload.latitude,
        longitude=payload.longitude,
        gps_accuracy=payload.gps_accuracy,
        location_source=payload.location_source or "LEGACY",
        location_recorded_at=payload.recorded_at,
        location_name=payload.location_name,
        landmark=payload.landmark,
        description=payload.description,
        reported_victim_count=payload.reported_victim_count,
        severity_score=severity.score,
        severity_level=severity.level.value,
        severity_reasons=list(severity.reasons),
        sensor_summary=payload.sensor_summary,
        status=IncidentStatus.ACTIVE.value if active else IncidentStatus.POSSIBLE_CRASH.value,
        demo_mode=True,
        is_synthetic=False,
        idempotency_key=payload.idempotency_key,
        detected_at=timestamp,
        confirmed_at=timestamp if active else None,
        created_at=timestamp,
        updated_at=timestamp,
    )
    db.add(incident)
    _flush(db)
    if payload.recorded_at is not None:
        db.add(IncidentLocation(incident_id=incident.id, latitude=payload.latitude,
                                longitude=payload.longitude, accuracy=payload.gps_accuracy,
                                recorded_at=payload.recorded_at))
    db.add(
        _event(
            incident,
            event_type="INCIDENT_CREATED",
            message="Incident created",
            actor_user_id=owner.id,
            metadata={"pending_confirmation": not active, "demo_mode": True},
            now=timestamp,
        )
    )
    db.add(
        _audit(
            incident,
            action="INCIDENT_CREATED",
            actor_user_id=owner.id,
            metadata={"status": incident.status, "demo_mode": True, "request_fingerprint": fingerprint},
            now=timestamp,
        )
    )
    if active:
        create_incident_alerts(db, incident=incident, owner=owner, now=timestamp)
    _commit(db)
    _run_post_commit_hooks(db, incident.id, "INCIDENT_CREATED")
    return IncidentMutation(incident, changed=True, created=True)


def list_incidents(
    db: Session,
    *,
    user: User,
    limit: int,
    offset: int,
) -> IncidentPage:
    scope = _incident_scope(user)
    base = select(Incident)
    count = select(func.count()).select_from(Incident)
    if scope is not None:
        base = base.where(scope)
        count = count.where(scope)
    total = int(db.scalar(count) or 0)
    incidents = db.scalars(
        base.order_by(Incident.created_at.desc(), Incident.id.desc())
        .limit(limit)
        .offset(offset)
    ).all()
    return IncidentPage(
        items=[incident_to_read(incident) for incident in incidents],
        total=total,
        limit=limit,
        offset=offset,
    )


def cancel_pending_work(db: Session, incident: Incident, user: User, now: datetime) -> None:
    incident_id = incident.id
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
    if isinstance(db, Session) and incident.demo_mode and not incident.is_synthetic:
        db.flush()
        AmbulanceService(db, user.id).cancel_for_closure(incident_id)


def confirm_incident(
    db: Session,
    *,
    user: User,
    incident_id: UUID,
    now: datetime | None = None,
) -> IncidentMutation:
    incident = get_incident_for_user(db, user, incident_id, lock=True)
    if incident.status == IncidentStatus.ACTIVE.value:
        if isinstance(db, Session):
            _commit(db)
        return IncidentMutation(incident, changed=False)
    if incident.status != IncidentStatus.POSSIBLE_CRASH.value:
        raise IncidentConflictError("Only a possible crash can be confirmed")
    timestamp = now or datetime.now(UTC)
    incident.status = IncidentStatus.ACTIVE.value
    incident.confirmed_at = timestamp
    incident.updated_at = timestamp
    db.add(
        _event(
            incident,
            event_type="INCIDENT_CONFIRMED",
            message="Simulated crash confirmed",
            actor_user_id=user.id,
            metadata={"demo_mode": True},
            now=timestamp,
        )
    )
    db.add(
        _audit(
            incident,
            action="INCIDENT_CONFIRMED",
            actor_user_id=user.id,
            metadata={"status": incident.status},
            now=timestamp,
        )
    )
    owner = user if user.id == incident.reported_by else db.get(User, incident.reported_by)
    create_incident_alerts(db, incident=incident, owner=owner, now=timestamp)
    _commit(db)
    _run_post_commit_hooks(db, incident.id, "INCIDENT_CONFIRMED")
    return IncidentMutation(incident, changed=True)


def cancel_incident(
    db: Session,
    *,
    user: User,
    incident_id: UUID,
    now: datetime | None = None,
) -> IncidentMutation:
    incident = get_incident_for_user(db, user, incident_id, lock=True)
    if incident.status == IncidentStatus.CANCELLED.value:
        return IncidentMutation(incident, changed=False)
    if incident.status not in {
        IncidentStatus.POSSIBLE_CRASH.value,
        IncidentStatus.ACTIVE.value,
    }:
        raise IncidentConflictError("Only a possible or active incident can be cancelled")
    timestamp = now or datetime.now(UTC)
    incident.status = IncidentStatus.CANCELLED.value
    incident.updated_at = timestamp
    cancel_pending_work(db, incident, user, timestamp)
    db.add(
        _event(
            incident,
            event_type="INCIDENT_CANCELLED",
            message="Incident cancelled",
            actor_user_id=user.id,
            metadata={
                "exact_location_access_revoked": True,
                "reservation_release_requested": True,
            },
            now=timestamp,
        )
    )
    db.add(
        _audit(
            incident,
            action="INCIDENT_CANCELLED",
            actor_user_id=user.id,
            metadata={"exact_location_access_revoked": True, "reservation_release_requested": True},
            now=timestamp,
        )
    )
    _commit(db)
    _run_post_commit_hooks(db, incident.id, "INCIDENT_CANCELLED")
    return IncidentMutation(incident, changed=True)


def resolve_incident(
    db: Session,
    *,
    user: User,
    incident_id: UUID,
    now: datetime | None = None,
) -> IncidentMutation:
    incident = get_incident_for_user(db, user, incident_id, lock=True)
    if incident.status == IncidentStatus.RESOLVED.value:
        return IncidentMutation(incident, changed=False)
    if incident.status != IncidentStatus.ACTIVE.value:
        raise IncidentConflictError("Only an active incident can be resolved")
    timestamp = now or datetime.now(UTC)
    incident.status = IncidentStatus.RESOLVED.value
    incident.resolved_at = timestamp
    incident.updated_at = timestamp
    cancel_pending_work(db, incident, user, timestamp)
    db.add(
        _event(
            incident,
            event_type="INCIDENT_RESOLVED",
            message="Incident resolved",
            actor_user_id=user.id,
            metadata={
                "exact_location_access_revoked": True,
                "reservation_release_requested": True,
            },
            now=timestamp,
        )
    )
    db.add(
        _audit(
            incident,
            action="INCIDENT_RESOLVED",
            actor_user_id=user.id,
            metadata={"exact_location_access_revoked": True, "reservation_release_requested": True},
            now=timestamp,
        )
    )
    _commit(db)
    _run_post_commit_hooks(db, incident.id, "INCIDENT_RESOLVED")
    return IncidentMutation(incident, changed=True)


def update_incident_location(
    db: Session,
    *,
    user: User,
    incident_id: UUID,
    payload: IncidentLocationUpdate,
    gps_stale_seconds: int,
    now: datetime | None = None,
) -> IncidentMutation:
    incident = get_incident_for_user(db, user, incident_id, lock=True)
    if incident.status not in {
        IncidentStatus.POSSIBLE_CRASH.value,
        IncidentStatus.ACTIVE.value,
    }:
        raise IncidentConflictError("Location cannot be updated for a closed incident")
    timestamp = now or datetime.now(UTC)
    recorded_at = payload.recorded_at or timestamp
    source = payload.location_source
    if incident.source == "WITNESS_REPORT" and source != "MANUAL":
        raise IncidentConflictError("Confirm the accident scene manually for a witness report")
    if source is None and incident.location_source not in {None, "LEGACY"}:
        raise IncidentConflictError("A confirmed location source is required")
    previous = incident.location_recorded_at
    if previous and recorded_at <= previous:
        if recorded_at == previous and (
            incident.latitude, incident.longitude, incident.gps_accuracy, incident.location_source
        ) == (payload.latitude, payload.longitude, payload.accuracy, source):
            if isinstance(db, Session):
                _commit(db)
            return IncidentMutation(incident, changed=False)
        raise StaleGPSUpdateError("A newer incident location is already recorded")
    validate_capture(recorded_at, source, timestamp, gps_stale_seconds)
    incident.latitude = payload.latitude
    incident.longitude = payload.longitude
    incident.gps_accuracy = payload.accuracy
    incident.location_source = source or "LEGACY"
    incident.location_recorded_at = recorded_at if source else None
    incident.updated_at = timestamp
    db.add(
        IncidentLocation(
            id=uuid4(),
            incident_id=incident.id,
            latitude=payload.latitude,
            longitude=payload.longitude,
            accuracy=payload.accuracy,
            recorded_at=recorded_at,
        )
    )
    db.add(
        _event(
            incident,
            event_type="VICTIM_LOCATION_UPDATED",
            message="Incident location updated",
            actor_user_id=user.id,
            metadata={"recorded_at": recorded_at.isoformat(), "gps_accuracy": payload.accuracy, "location_source": incident.location_source},
            now=timestamp,
        )
    )
    db.add(
        _audit(
            incident,
            action="VICTIM_LOCATION_UPDATED",
            actor_user_id=user.id,
            metadata={"recorded_at": recorded_at.isoformat(), "gps_accuracy": payload.accuracy, "location_source": incident.location_source},
            now=timestamp,
        )
    )
    _commit(db)
    _run_post_commit_hooks(db, incident.id, "VICTIM_LOCATION_UPDATED")
    return IncidentMutation(incident, changed=True)


def list_timeline(db: Session, *, user: User, incident_id: UUID) -> list[IncidentEventRead]:
    incident = get_incident_for_user(db, user, incident_id)
    events = db.scalars(
        select(IncidentEvent)
        .where(IncidentEvent.incident_id == incident.id)
        .order_by(IncidentEvent.created_at, IncidentEvent.id)
    ).all()
    return [event_to_read(event) for event in events]

