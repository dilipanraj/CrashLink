from uuid import uuid4

from sqlalchemy import (
    BOOLEAN,
    DOUBLE_PRECISION,
    INTEGER,
    TEXT,
    TIMESTAMP,
    VARCHAR,
    CheckConstraint,
    ForeignKey,
    false,
    func,
    true,
)
from sqlalchemy.dialects.postgresql import (
    JSONB,
    UUID,
)
from sqlalchemy.orm import (
    mapped_column,
    relationship,
)

from ..base import Base


class Hospital(Base):
    __tablename__ = "hospitals"
    __table_args__ = (
        CheckConstraint(
            'jsonb_typeof(capabilities) = \'array\' AND capabilities <@ \'["EMERGENCY_DEPARTMENT", "TRAUMA_CARE", "CT_SCAN", "BLOOD_BANK", "ICU", "SURGERY"]\'::jsonb',
            name="capabilities",
        ),
        CheckConstraint(
            "latitude BETWEEN -90 AND 90",
            name="latitude",
        ),
        CheckConstraint(
            "longitude BETWEEN -180 AND 180",
            name="longitude",
        ),
    )

    id = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid4)
    staff_user_id = mapped_column(UUID(as_uuid=True), ForeignKey("users.id"), index=True)
    name = mapped_column(VARCHAR(150), nullable=False)
    address = mapped_column(TEXT, nullable=False)
    phone = mapped_column(VARCHAR(20))
    latitude = mapped_column(DOUBLE_PRECISION, nullable=False)
    longitude = mapped_column(DOUBLE_PRECISION, nullable=False)
    capabilities = mapped_column(JSONB(none_as_null=True), nullable=False)
    is_active = mapped_column(BOOLEAN, nullable=False, index=True, server_default=true())
    demo_mode = mapped_column(BOOLEAN, nullable=False, server_default=true())
    created_at = mapped_column(
        TIMESTAMP(timezone=True),
        nullable=False,
        server_default=func.now(),
    )

    staff = relationship(
        "User",
        back_populates="hospitals",
    )
    availability = relationship(
        "HospitalAvailability",
        back_populates="hospital",
        passive_deletes="all",
        uselist=False,
    )
    hospital_prealerts = relationship(
        "HospitalPrealert",
        back_populates="hospital",
        passive_deletes="all",
    )
    ambulance_dispatches = relationship(
        "AmbulanceDispatch",
        back_populates="hospital",
        passive_deletes="all",
    )


class HospitalAvailability(Base):
    __tablename__ = "hospital_availability"
    __table_args__ = (
        CheckConstraint(
            "emergency_beds_available >= 0",
            name="emergency_beds_available",
        ),
        CheckConstraint(
            "icu_beds_available >= 0",
            name="icu_beds_available",
        ),
    )

    id = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid4)
    hospital_id = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("hospitals.id"),
        nullable=False,
        unique=True,
    )
    emergency_beds_available = mapped_column(INTEGER, nullable=False)
    icu_beds_available = mapped_column(INTEGER, nullable=False)
    trauma_team_available = mapped_column(BOOLEAN, nullable=False, server_default=false())
    ct_scan_available = mapped_column(BOOLEAN, nullable=False, server_default=false())
    blood_bank_available = mapped_column(BOOLEAN, nullable=False, server_default=false())
    accepting_patients = mapped_column(BOOLEAN, nullable=False, server_default=false())
    updated_at = mapped_column(
        TIMESTAMP(timezone=True),
        nullable=False,
        server_default=func.now(),
        onupdate=func.now(),
    )

    hospital = relationship(
        "Hospital",
        back_populates="availability",
    )


class HospitalPrealert(Base):
    __tablename__ = "hospital_prealerts"
    __table_args__ = (
        CheckConstraint(
            "status IN ('PENDING', 'ACCEPTED', 'REJECTED', 'PATIENT_ARRIVED', 'CANCELLED')",
            name="status",
        ),
    )

    id = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid4)
    incident_id = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("incidents.id"),
        nullable=False,
        index=True,
    )
    hospital_id = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("hospitals.id"),
        nullable=False,
        index=True,
    )
    status = mapped_column(VARCHAR(30), nullable=False)
    emergency_summary = mapped_column(TEXT, nullable=False)
    estimated_arrival_at = mapped_column(TIMESTAMP(timezone=True))
    rejection_reason = mapped_column(TEXT)
    created_at = mapped_column(
        TIMESTAMP(timezone=True),
        nullable=False,
        server_default=func.now(),
    )
    responded_at = mapped_column(TIMESTAMP(timezone=True))
    updated_at = mapped_column(
        TIMESTAMP(timezone=True),
        nullable=False,
        server_default=func.now(),
        onupdate=func.now(),
    )

    incident = relationship(
        "Incident",
        back_populates="hospital_prealerts",
    )
    hospital = relationship(
        "Hospital",
        back_populates="hospital_prealerts",
    )
