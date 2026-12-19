"""Transactional, deduplicated in-app and simulated SMS alerts."""

from __future__ import annotations

from datetime import UTC, datetime
from uuid import UUID, uuid4

from sqlalchemy import select
from sqlalchemy.orm import Session

from ..models import Alert, EmergencyContact, Incident, User


def make_deduplication_key(
    incident_id: UUID | str,
    channel: str,
    alert_type: str,
    *,
    recipient_user_id: UUID | str | None = None,
    recipient_address: str | None = None,
) -> str:
    recipient = str(recipient_user_id) if recipient_user_id is not None else recipient_address or "none"
    return f"{incident_id}:{recipient}:{channel}:{alert_type}"


def create_alert(
    db: Session,
    *,
    incident: Incident,
    channel: str,
    alert_type: str,
    message: str,
    recipient_user_id: UUID | None = None,
    recipient_address: str | None = None,
    now: datetime | None = None,
) -> Alert:
    """Return an existing alert for the same key or stage one new row.

    The caller owns the surrounding transaction. The database unique
    constraint remains the final race-safe guard for ``deduplication_key``.
    """

    if channel not in {"IN_APP", "MOCK_SMS"}:
        raise ValueError("Only IN_APP and MOCK_SMS alerts are owned by this service")
    if recipient_user_id is None and not recipient_address:
        raise ValueError("An alert recipient is required")
    key = make_deduplication_key(
        incident.id,
        channel,
        alert_type,
        recipient_user_id=recipient_user_id,
        recipient_address=recipient_address,
    )
    existing = db.scalar(select(Alert).where(Alert.deduplication_key == key))
    if existing is not None:
        return existing

    created_at = now or datetime.now(UTC)
    simulated = channel == "MOCK_SMS"
    alert = Alert(
        id=uuid4(),
        incident_id=incident.id,
        recipient_user_id=recipient_user_id,
        recipient_address=recipient_address,
        channel=channel,
        alert_type=alert_type,
        message=message,
        status="SIMULATED" if simulated else "PENDING",
        deduplication_key=key,
        sent_at=created_at if simulated else None,
        created_at=created_at,
    )
    db.add(alert)
    flush = getattr(db, "flush", None)
    if flush is not None:
        flush()
    return alert


def create_incident_alerts(
    db: Session,
    *,
    incident: Incident,
    owner: User,
    contacts: list[EmergencyContact] | None = None,
    now: datetime | None = None,
) -> list[Alert]:
    """Create the owner's in-app alert and deduplicated mock contact SMS rows."""

    message = f"CrashLink incident {incident.incident_code} is {incident.status}."
    alerts = [
        create_alert(
            db,
            incident=incident,
            channel="IN_APP",
            alert_type="INCIDENT_CREATED" if incident.status == "ACTIVE" else "INCIDENT_PENDING",
            message=message,
            recipient_user_id=owner.id,
            now=now,
        )
    ]
    if contacts is None:
        contacts = list(
            db.scalars(
                select(EmergencyContact).where(EmergencyContact.user_id == owner.id)
            ).all()
        )
    for contact in contacts:
        alerts.append(
            create_alert(
                db,
                incident=incident,
                channel="MOCK_SMS",
                alert_type="EMERGENCY_CONTACT",
                message=message,
                recipient_user_id=owner.id,
                recipient_address=contact.phone,
                now=now,
            )
        )
    return alerts

