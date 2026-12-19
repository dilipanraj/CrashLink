"""Emergency-contact request and response schemas."""

from datetime import datetime

from pydantic import Field, field_validator

from .common import APIModel, normalize_uuid, normalize_utc


class ContactCreate(APIModel):
    name: str = Field(min_length=1, max_length=120)
    phone: str = Field(min_length=1, max_length=20)
    relationship: str = Field(min_length=1, max_length=50)
    is_primary: bool = False


class ContactUpdate(APIModel):
    name: str | None = Field(default=None, min_length=1, max_length=120)
    phone: str | None = Field(default=None, min_length=1, max_length=20)
    relationship: str | None = Field(default=None, min_length=1, max_length=50)
    is_primary: bool | None = None


class ContactRead(APIModel):
    id: str
    user_id: str
    name: str
    phone: str
    relationship: str
    is_primary: bool
    created_at: datetime

    _ids_are_uuid = field_validator("id", "user_id", mode="before")(normalize_uuid)
    _created_at_is_utc = field_validator("created_at", mode="before")(normalize_utc)

