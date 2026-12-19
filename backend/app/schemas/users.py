"""User profile request and response schemas."""

from datetime import datetime

from pydantic import Field, field_validator

from .common import APIModel, normalize_uuid, normalize_utc
from .enums import UserRole


class UserRead(APIModel):
    id: str
    full_name: str
    email: str
    phone: str | None = None
    role: UserRole
    blood_group: str | None = None
    medical_notes: str | None = None
    preferred_language: str
    is_active: bool
    created_at: datetime
    updated_at: datetime

    _id_is_uuid = field_validator("id", mode="before")(normalize_uuid)
    _created_at_is_utc = field_validator("created_at", mode="before")(normalize_utc)
    _updated_at_is_utc = field_validator("updated_at", mode="before")(normalize_utc)


class UserUpdate(APIModel):
    """Only self-editable profile fields are accepted; role is never writable."""

    full_name: str | None = Field(default=None, min_length=1, max_length=120)
    phone: str | None = Field(default=None, max_length=20)
    blood_group: str | None = Field(default=None, max_length=10)
    medical_notes: str | None = None
    preferred_language: str | None = Field(default=None, min_length=2, max_length=5)

