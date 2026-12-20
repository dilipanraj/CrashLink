"""Responder profile, invitation, and safety-gate schemas."""

from datetime import datetime
from typing import Literal

from pydantic import Field, field_validator

from .common import APIModel, normalize_optional_utc, normalize_optional_uuid
from .enums import (
    IncidentType,
    ResponderAssignedRole,
    ResponderResponseStatus,
    ResponderSkill,
    ResponderVerificationStatus,
    SeverityLevel,
)


class ResponderAvailabilityUpdate(APIModel):
    is_available: bool


class ResponderLocationUpdate(APIModel):
    latitude: float = Field(ge=-90, le=90)
    longitude: float = Field(ge=-180, le=180)
    accuracy: float | None = Field(default=None, ge=0)
    location_updated_at: datetime | None = None

    _updated_at_is_utc = field_validator("location_updated_at", mode="before")(normalize_optional_utc)


class ResponderMeRead(APIModel):
    id: str
    user_id: str
    verification_status: ResponderVerificationStatus
    skills: list[ResponderSkill]
    is_available: bool
    latitude: float | None = None
    longitude: float | None = None
    location_updated_at: datetime | None = None
    gps_stale: bool

    _ids_are_uuid = field_validator("id", "user_id", mode="before")(normalize_optional_uuid)
    _updated_at_is_utc = field_validator("location_updated_at", mode="before")(normalize_optional_utc)


class ResponderAccept(APIModel):
    safety_checklist_confirmed: Literal[True]


class ResponderStatusUpdate(APIModel):
    status: ResponderResponseStatus


class BlurredResponderLocation(APIModel):
    latitude: float = Field(ge=-90, le=90)
    longitude: float = Field(ge=-180, le=180)
    radius_m: int = Field(default=200, ge=1)


class ExactResponderLocation(APIModel):
    latitude: float = Field(ge=-90, le=90)
    longitude: float = Field(ge=-180, le=180)


class ResponderInvitationRead(APIModel):
    response_id: str
    incident_id: str
    incident_type: IncidentType
    urgency_level: SeverityLevel
    location: BlurredResponderLocation | None
    exact_location: ExactResponderLocation | None = None
    status: ResponderResponseStatus
    assigned_role: ResponderAssignedRole | None = None

    _ids_are_uuid = field_validator("response_id", "incident_id", mode="before")(normalize_optional_uuid)


class ResponderInvitationPage(APIModel):
    items: list[ResponderInvitationRead]
    total: int = Field(ge=0)

