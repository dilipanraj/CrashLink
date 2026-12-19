"""Authorized in-app and simulated SMS alert queries."""

from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from ..dependencies import get_current_user, get_db
from ..models import Alert, User
from ..schemas import AlertPage, AlertRead, SuccessEnvelope
from ..services.incident_service import (
    IncidentForbiddenError,
    IncidentNotFoundError,
    get_incident_for_user,
)


router = APIRouter(tags=["alerts"])


def _alert_read(alert: Alert) -> AlertRead:
    return AlertRead(
        id=str(alert.id),
        incident_id=str(alert.incident_id),
        recipient_user_id=str(alert.recipient_user_id) if alert.recipient_user_id else None,
        recipient_address=alert.recipient_address,
        channel=alert.channel,
        alert_type=alert.alert_type,
        message=alert.message,
        status=alert.status,
        sent_at=alert.sent_at,
        created_at=alert.created_at,
    )


def _page(db: Session, statement, count_statement, *, limit: int, offset: int) -> AlertPage:
    total = int(db.scalar(count_statement) or 0)
    alerts = db.scalars(
        statement.order_by(Alert.created_at.desc(), Alert.id.desc()).limit(limit).offset(offset)
    ).all()
    return AlertPage(
        items=[_alert_read(alert) for alert in alerts],
        total=total,
        limit=limit,
        offset=offset,
    )


@router.get("/alerts/me", response_model=SuccessEnvelope)
def list_my_alerts(
    limit: int = Query(default=20, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    statement = select(Alert).where(Alert.recipient_user_id == current_user.id)
    count_statement = select(func.count()).select_from(Alert).where(Alert.recipient_user_id == current_user.id)
    page = _page(db, statement, count_statement, limit=limit, offset=offset)
    return {"success": True, "message": "Alerts returned", "data": page}


@router.get("/incidents/{incident_id}/alerts", response_model=SuccessEnvelope)
def list_incident_alerts(
    incident_id: UUID,
    limit: int = Query(default=20, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    try:
        incident = get_incident_for_user(db, current_user, incident_id)
    except IncidentNotFoundError:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={"message": "Incident not found", "error_code": "INCIDENT_NOT_FOUND"},
        )
    except IncidentForbiddenError:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail={"message": "Incident access is not authorized", "error_code": "INCIDENT_FORBIDDEN"},
        )
    statement = select(Alert).where(Alert.incident_id == incident.id)
    count_statement = select(func.count()).select_from(Alert).where(Alert.incident_id == incident.id)
    page = _page(db, statement, count_statement, limit=limit, offset=offset)
    return {"success": True, "message": "Incident alerts returned", "data": page}

