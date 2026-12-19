"""Admin-only request and response schemas."""

from datetime import datetime
from typing import Any

from pydantic import Field, field_validator

from .common import APIModel, normalize_optional_uuid, normalize_optional_utc
from .enums import IncidentStatus, ResponderVerificationStatus, UserRole


class AdminResponderVerificationUpdate(APIModel):
    verification_status: ResponderVerificationStatus


class AdminIncidentStatusUpdate(APIModel):
    status: IncidentStatus
    reason: str | None = Field(default=None, max_length=500)


class AdminUserRead(APIModel):
    id: str
    full_name: str
    email: str
    role: UserRole
    is_active: bool
    created_at: datetime

    _id_is_uuid = field_validator("id", mode="before")(normalize_optional_uuid)
    _created_at_is_utc = field_validator("created_at", mode="before")(normalize_optional_utc)


class AdminPage(APIModel):
    items: list[Any]
    total: int = Field(ge=0)
    limit: int = Field(ge=1, le=100)
    offset: int = Field(ge=0)


class AdminAuditLogRead(APIModel):
    id: str
    actor_user_id: str | None = None
    action: str
    entity_type: str
    entity_id: str | None = None
    metadata: dict[str, Any]
    created_at: datetime

    _ids_are_uuid = field_validator("id", "actor_user_id", "entity_id", mode="before")(
        normalize_optional_uuid
    )
    _created_at_is_utc = field_validator("created_at", mode="before")(normalize_optional_utc)
