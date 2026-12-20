"""Incident, GPS, and timeline schemas."""

from datetime import datetime
from typing import Any, Literal

from pydantic import Field, field_validator, model_validator

from .common import APIModel, normalize_optional_uuid, normalize_optional_utc, normalize_utc
from .enums import IncidentSource, IncidentStatus, IncidentType, SeverityLevel


class IncidentCreate(APIModel):
    incident_type: IncidentType
    source: IncidentSource
    latitude: float | None = Field(default=None, ge=-90, le=90)
    longitude: float | None = Field(default=None, ge=-180, le=180)
    gps_accuracy: float | None = Field(default=None, ge=0, allow_inf_nan=False)
    location_source: Literal["GPS", "MANUAL", "UNAVAILABLE"] | None = None
    recorded_at: datetime | None = None

    _recorded_at_is_utc = field_validator("recorded_at", mode="before")(normalize_optional_utc)

    @model_validator(mode="after")
    def location_shape(self):
        if self.location_source == "UNAVAILABLE":
            if any(value is not None for value in (self.latitude, self.longitude, self.gps_accuracy, self.recorded_at)):
                raise ValueError("An unavailable location cannot include a pin, accuracy or time")
        elif self.latitude is None or self.longitude is None:
            raise ValueError("Both coordinates are required")
        elif self.location_source and self.recorded_at is None:
            raise ValueError("A confirmed pin requires a capture timestamp")
        elif self.location_source == "MANUAL" and self.gps_accuracy is not None:
            raise ValueError("Manual pins cannot claim GPS accuracy")
        elif self.location_source is None and self.recorded_at is not None:
            raise ValueError("A capture timestamp requires a location source")
        return self

    location_name: str | None = Field(default=None, max_length=255)
    landmark: str | None = Field(default=None, max_length=255)
    description: str | None = Field(default=None, max_length=5000)
    reported_victim_count: int | None = Field(default=None, ge=1)
    sensor_summary: dict[str, Any] | None = None
    # Accepted for frontend compatibility but enforced to true by the service.
    demo_mode: bool = True
    idempotency_key: str = Field(min_length=1, max_length=100)


class IncidentRead(APIModel):
    id: str
    incident_code: str
    reported_by: str
    victim_user_id: str | None = None
    incident_type: IncidentType
    source: IncidentSource
    latitude: float | None
    longitude: float | None
    location_source: Literal["GPS", "MANUAL", "UNAVAILABLE", "LEGACY"] = "LEGACY"
    recorded_at: datetime | None = None
    gps_accuracy: float | None = None
    location_name: str | None = None
    landmark: str | None = None
    description: str | None = None
    reported_victim_count: int | None = None
    severity_score: int | None = Field(default=None, ge=0, le=100)
    severity_level: SeverityLevel
    severity_reasons: list[str]
    sensor_summary: dict[str, Any] | None = None
    status: IncidentStatus
    demo_mode: bool
    is_synthetic: bool
    idempotency_key: str
    detected_at: datetime
    confirmed_at: datetime | None = None
    resolved_at: datetime | None = None
    created_at: datetime
    updated_at: datetime

    _ids_are_uuid = field_validator("id", "reported_by", "victim_user_id", mode="before")(normalize_optional_uuid)
    _timestamps_are_utc = field_validator(
        "detected_at", "confirmed_at", "resolved_at", "created_at", "updated_at", mode="before"
    )(normalize_optional_utc)


class IncidentLocationUpdate(APIModel):
    latitude: float = Field(ge=-90, le=90)
    longitude: float = Field(ge=-180, le=180)
    accuracy: float | None = Field(default=None, ge=0, allow_inf_nan=False)
    location_source: Literal["GPS", "MANUAL"] | None = None
    recorded_at: datetime | None = None

    _recorded_at_is_utc = field_validator("recorded_at", mode="before")(normalize_optional_utc)

    @model_validator(mode="after")
    def location_shape(self):
        if self.location_source and self.recorded_at is None:
            raise ValueError("A confirmed pin requires a capture timestamp")
        if self.location_source == "MANUAL" and self.accuracy is not None:
            raise ValueError("Manual pins cannot claim GPS accuracy")
        return self


class IncidentEventRead(APIModel):
    id: str
    incident_id: str
    actor_user_id: str | None = None
    event_type: str
    message: str
    metadata: dict[str, Any]
    created_at: datetime

    _ids_are_uuid = field_validator("id", "incident_id", "actor_user_id", mode="before")(normalize_optional_uuid)
    _created_at_is_utc = field_validator("created_at", mode="before")(normalize_utc)


class IncidentPage(APIModel):
    items: list[IncidentRead]
    total: int = Field(ge=0)
    limit: int = Field(ge=1, le=100)
    offset: int = Field(ge=0)

