"""Hospital availability and prealert schemas."""

from datetime import datetime
from uuid import UUID

from pydantic import Field, model_validator, field_validator

from .common import APIModel, normalize_optional_uuid, normalize_optional_utc
from .enums import HospitalCapability, HospitalPrealertStatus


class HospitalAvailabilityUpdate(APIModel):
    emergency_beds_available: int | None = Field(default=None, ge=0)
    icu_beds_available: int | None = Field(default=None, ge=0)
    trauma_team_available: bool | None = None
    ct_scan_available: bool | None = None
    blood_bank_available: bool | None = None
    accepting_patients: bool | None = None


class HospitalAvailabilityRead(APIModel):
    emergency_beds_available: int
    icu_beds_available: int
    trauma_team_available: bool
    ct_scan_available: bool
    blood_bank_available: bool
    accepting_patients: bool
    updated_at: datetime

    _updated_at_is_utc = field_validator("updated_at", mode="before")(normalize_optional_utc)


class HospitalRead(APIModel):
    id: str
    staff_user_id: str | None = None
    name: str
    address: str
    phone: str | None = None
    latitude: float = Field(ge=-90, le=90)
    longitude: float = Field(ge=-180, le=180)
    capabilities: list[HospitalCapability]
    is_active: bool
    demo_mode: bool
    availability: HospitalAvailabilityRead | None = None

    _ids_are_uuid = field_validator("id", "staff_user_id", mode="before")(normalize_optional_uuid)


class HospitalMatchRead(HospitalRead):
    distance_km: float = Field(ge=0)
    match_reasons: list[str]


class HospitalPage(APIModel):
    items: list[HospitalRead]
    total: int = Field(ge=0)


class HospitalMatchPage(APIModel):
    items: list[HospitalMatchRead]
    total: int = Field(ge=0)


class PrealertCreate(APIModel):
    incident_id: UUID
    hospital_id: UUID


class PrealertStatusUpdate(APIModel):
    status: HospitalPrealertStatus
    rejection_reason: str | None = Field(default=None, max_length=1000)

    @model_validator(mode="after")
    def rejection_shape(self):
        if self.status not in {HospitalPrealertStatus.ACCEPTED, HospitalPrealertStatus.REJECTED,
                               HospitalPrealertStatus.PATIENT_ARRIVED}:
            raise ValueError("Unsupported hospital transition")
        if self.status == HospitalPrealertStatus.REJECTED:
            if not self.rejection_reason:
                raise ValueError("A nonblank rejection reason is required")
        elif self.rejection_reason is not None:
            raise ValueError("Only a rejection can include a reason")
        return self



class PrealertRead(APIModel):
    id: str
    incident_id: str
    hospital_id: str
    status: HospitalPrealertStatus
    emergency_summary: str
    estimated_arrival_at: datetime | None = None
    rejection_reason: str | None = None
    created_at: datetime
    responded_at: datetime | None = None
    updated_at: datetime

    _ids_are_uuid = field_validator("id", "incident_id", "hospital_id", mode="before")(normalize_optional_uuid)
    _timestamps_are_utc = field_validator(
        "estimated_arrival_at", "created_at", "responded_at", "updated_at", mode="before"
    )(normalize_optional_utc)

