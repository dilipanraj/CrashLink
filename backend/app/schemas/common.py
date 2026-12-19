"""Shared API envelopes and validation primitives."""

from datetime import UTC, datetime
from typing import Any, Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_serializer, field_validator


def normalize_uuid(value: UUID | str) -> str:
    """Validate a UUID and expose it as its canonical string representation."""

    try:
        return str(value if isinstance(value, UUID) else UUID(str(value)))
    except (TypeError, ValueError, AttributeError) as exc:
        raise ValueError("must be a valid UUID") from exc


def normalize_optional_uuid(value: UUID | str | None) -> str | None:
    if value is None:
        return None
    return normalize_uuid(value)


def normalize_utc(value: datetime | str) -> datetime:
    """Require an offset-aware timestamp and normalize it to UTC."""

    if isinstance(value, str):
        try:
            value = datetime.fromisoformat(value.replace("Z", "+00:00"))
        except ValueError as exc:
            raise ValueError("must be an ISO 8601 timestamp") from exc
    if value.tzinfo is None or value.utcoffset() is None:
        raise ValueError("timestamp must include a UTC offset")
    return value.astimezone(UTC)


def normalize_optional_utc(value: datetime | str | None) -> datetime | None:
    if value is None:
        return None
    return normalize_utc(value)


class APIModel(BaseModel):
    model_config = ConfigDict(extra="forbid", from_attributes=True, str_strip_whitespace=True)

    @field_serializer("*", when_used="json")
    def serialize_wire_values(self, value: Any) -> Any:
        if isinstance(value, datetime):
            return normalize_utc(value).isoformat().replace("+00:00", "Z")
        if isinstance(value, UUID):
            return str(value)
        return value.value if hasattr(value, "value") else value


class SuccessEnvelope(APIModel):
    model_config = ConfigDict(extra="allow", from_attributes=True)

    success: Literal[True] = True
    message: str
    data: Any | None = None


class ErrorEnvelope(APIModel):
    model_config = ConfigDict(extra="allow", from_attributes=True)

    success: Literal[False] = False
    message: str
    error_code: str | None = None
    details: Any | None = Field(default=None)


class CoordinateSchema(APIModel):
    latitude: float = Field(ge=-90, le=90)
    longitude: float = Field(ge=-180, le=180)
    accuracy: float | None = Field(default=None, ge=0)


class HospitalAvailabilitySchema(APIModel):
    emergency_beds_available: int = Field(ge=0)
    icu_beds_available: int = Field(ge=0)


class DistanceSchema(APIModel):
    distance_km: float = Field(ge=0)


class SeverityScoreSchema(APIModel):
    severity_score: int = Field(ge=0, le=100)


class TimestampSchema(APIModel):
    timestamp: datetime

    _timestamp_is_utc = field_validator("timestamp", mode="before")(normalize_utc)

