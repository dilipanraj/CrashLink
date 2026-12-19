"""Alert response schemas."""

from datetime import datetime
from typing import Any

from pydantic import Field, field_validator

from .common import APIModel, normalize_optional_uuid, normalize_optional_utc
from .enums import AlertChannel, AlertStatus


class AlertRead(APIModel):
    id: str
    incident_id: str
    recipient_user_id: str | None = None
    recipient_address: str | None = None
    channel: AlertChannel
    alert_type: str
    message: str
    status: AlertStatus
    sent_at: datetime | None = None
    created_at: datetime

    _ids_are_uuid = field_validator("id", "incident_id", "recipient_user_id", mode="before")(normalize_optional_uuid)
    _timestamps_are_utc = field_validator("sent_at", "created_at", mode="before")(normalize_optional_utc)


class AlertPage(APIModel):
    items: list[AlertRead]
    total: int = Field(ge=0)
    limit: int = Field(ge=1, le=100)
    offset: int = Field(ge=0)

