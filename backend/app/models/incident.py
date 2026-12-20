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
    Index,
    false,
    text,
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


class Incident(Base):
    __tablename__ = "incidents"
    __table_args__ = (
        CheckConstraint(
            "source IN ('MANUAL_SOS', 'SIMULATED_CRASH', 'WITNESS_REPORT')",
            name="source",
        ),
        CheckConstraint(
            "incident_type IN ('ROAD_ACCIDENT', 'MEDICAL_EMERGENCY', 'OTHER_EMERGENCY')",
            name="incident_type",
        ),
        CheckConstraint(
            "status IN ('POSSIBLE_CRASH', 'ACTIVE', 'CANCELLED', 'RESOLVED')",
            name="status",
        ),
        CheckConstraint(
            "severity_level IN ('UNKNOWN', 'LOW', 'MEDIUM', 'HIGH', 'CRITICAL')",
            name="severity_level",
        ),
        CheckConstraint("location_source IN ('GPS', 'MANUAL', 'UNAVAILABLE', 'LEGACY')", name="location_source"),
        CheckConstraint("(latitude IS NULL) = (longitude IS NULL)", name="coordinate_pair"),
        CheckConstraint("(location_source = 'UNAVAILABLE' AND latitude IS NULL AND gps_accuracy IS NULL AND location_recorded_at IS NULL) OR (location_source = 'LEGACY' AND latitude IS NOT NULL AND location_recorded_at IS NULL) OR (location_source IN ('GPS', 'MANUAL') AND latitude IS NOT NULL AND location_recorded_at IS NOT NULL AND isfinite(location_recorded_at) AND (location_source = 'GPS' OR gps_accuracy IS NULL))", name="location_consistency"),
        Index("ix_incidents_location", "latitude", "longitude"),
        CheckConstraint(
            "latitude BETWEEN -90 AND 90",
            name="latitude",
        ),
        CheckConstraint(
            "longitude BETWEEN -180 AND 180",
            name="longitude",
        ),
        CheckConstraint(
            "gps_accuracy >= 0 AND gps_accuracy < 'Infinity'",
            name="gps_accuracy",
        ),
        CheckConstraint(
            "reported_victim_count > 0",
            name="reported_victim_count",
        ),
        CheckConstraint(
            "severity_score BETWEEN 0 AND 100",
            name="severity_score",
        ),
    )

    id = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid4)
    incident_code = mapped_column(VARCHAR(30), nullable=False, unique=True)
    reported_by = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("users.id"),
        nullable=False,
        index=True,
    )
    victim_user_id = mapped_column(UUID(as_uuid=True), ForeignKey("users.id"), index=True)
    incident_type = mapped_column(VARCHAR(30), nullable=False)
    source = mapped_column(VARCHAR(30), nullable=False)
    latitude = mapped_column(DOUBLE_PRECISION)
    longitude = mapped_column(DOUBLE_PRECISION)
    gps_accuracy = mapped_column(DOUBLE_PRECISION)
    location_name = mapped_column(VARCHAR(255))
    landmark = mapped_column(VARCHAR(255))
    description = mapped_column(TEXT)
    reported_victim_count = mapped_column(INTEGER)
    severity_score = mapped_column(INTEGER)
    severity_level = mapped_column(VARCHAR(20))
    severity_reasons = mapped_column(JSONB(none_as_null=True), nullable=False)
    sensor_summary = mapped_column(JSONB(none_as_null=True))
    status = mapped_column(VARCHAR(30), nullable=False, index=True)
    demo_mode = mapped_column(BOOLEAN, nullable=False, index=True, server_default=true())
    is_synthetic = mapped_column(BOOLEAN, nullable=False, index=True, server_default=false())
    idempotency_key = mapped_column(VARCHAR(100), nullable=False, unique=True)
    detected_at = mapped_column(
        TIMESTAMP(timezone=True),
        nullable=False,
        server_default=func.now(),
    )
    confirmed_at = mapped_column(TIMESTAMP(timezone=True))
    resolved_at = mapped_column(TIMESTAMP(timezone=True))
    created_at = mapped_column(
        TIMESTAMP(timezone=True),
        nullable=False,
        index=True,
        server_default=func.now(),
    )
    updated_at = mapped_column(
        TIMESTAMP(timezone=True),
        nullable=False,
        server_default=func.now(),
        onupdate=func.now(),
    )

    location_source = mapped_column(VARCHAR(20), nullable=False, server_default=text("'LEGACY'"))
    location_recorded_at = mapped_column(TIMESTAMP(timezone=True))

    reporter = relationship(
        "User",
        back_populates="reported_incidents",
        foreign_keys="Incident.reported_by",
    )
    victim = relationship(
        "User",
        back_populates="victim_incidents",
        foreign_keys="Incident.victim_user_id",
    )
    incident_locations = relationship(
        "IncidentLocation",
        back_populates="incident",
        passive_deletes="all",
    )
    incident_events = relationship(
        "IncidentEvent",
        back_populates="incident",
        passive_deletes="all",
    )
    alerts = relationship(
        "Alert",
        back_populates="incident",
        passive_deletes="all",
    )
    responder_responses = relationship(
        "ResponderResponse",
        back_populates="incident",
        passive_deletes="all",
    )
    hospital_prealerts = relationship(
        "HospitalPrealert",
        back_populates="incident",
        passive_deletes="all",
    )
    ambulance_dispatches = relationship(
        "AmbulanceDispatch",
        back_populates="incident",
        passive_deletes="all",
    )
    ai_assessments = relationship(
        "AIAssessment",
        back_populates="incident",
        passive_deletes="all",
    )


class IncidentLocation(Base):
    __tablename__ = "incident_locations"
    __table_args__ = (
        CheckConstraint(
            "latitude BETWEEN -90 AND 90",
            name="latitude",
        ),
        CheckConstraint(
            "longitude BETWEEN -180 AND 180",
            name="longitude",
        ),
        CheckConstraint(
            "accuracy >= 0 AND accuracy < 'Infinity'",
            name="accuracy",
        ),
    )

    id = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid4)
    incident_id = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("incidents.id"),
        nullable=False,
        index=True,
    )
    latitude = mapped_column(DOUBLE_PRECISION, nullable=False)
    longitude = mapped_column(DOUBLE_PRECISION, nullable=False)
    accuracy = mapped_column(DOUBLE_PRECISION)
    recorded_at = mapped_column(
        TIMESTAMP(timezone=True),
        nullable=False,
        server_default=func.now(),
    )

    incident = relationship(
        "Incident",
        back_populates="incident_locations",
    )


class IncidentEvent(Base):
    __tablename__ = "incident_events"

    id = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid4)
    incident_id = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("incidents.id"),
        nullable=False,
        index=True,
    )
    actor_user_id = mapped_column(UUID(as_uuid=True), ForeignKey("users.id"), index=True)
    event_type = mapped_column(VARCHAR(50), nullable=False)
    message = mapped_column(TEXT, nullable=False)
    event_metadata = mapped_column("metadata", JSONB(none_as_null=True), nullable=False)
    created_at = mapped_column(
        TIMESTAMP(timezone=True),
        nullable=False,
        index=True,
        server_default=func.now(),
    )

    incident = relationship(
        "Incident",
        back_populates="incident_events",
    )
    actor = relationship(
        "User",
        back_populates="incident_events",
    )


class Alert(Base):
    __tablename__ = "alerts"
    __table_args__ = (
        CheckConstraint(
            "channel IN ('IN_APP', 'MOCK_SMS', 'TWILIO_TEST')",
            name="channel",
        ),
        CheckConstraint(
            "status IN ('PENDING', 'SENT', 'FAILED', 'SIMULATED')",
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
    recipient_user_id = mapped_column(UUID(as_uuid=True), ForeignKey("users.id"), index=True)
    recipient_address = mapped_column(VARCHAR(255))
    channel = mapped_column(VARCHAR(30), nullable=False)
    alert_type = mapped_column(VARCHAR(50), nullable=False)
    message = mapped_column(TEXT, nullable=False)
    status = mapped_column(VARCHAR(30), nullable=False)
    deduplication_key = mapped_column(VARCHAR(150), nullable=False, unique=True)
    sent_at = mapped_column(TIMESTAMP(timezone=True))
    created_at = mapped_column(
        TIMESTAMP(timezone=True),
        nullable=False,
        server_default=func.now(),
    )

    incident = relationship(
        "Incident",
        back_populates="alerts",
    )
    recipient = relationship(
        "User",
        back_populates="received_alerts",
    )


class AIAssessment(Base):
    __tablename__ = "ai_assessments"
    __table_args__ = (
        CheckConstraint(
            'jsonb_typeof(suggested_capabilities) = \'array\' AND suggested_capabilities <@ \'["EMERGENCY_DEPARTMENT", "TRAUMA_CARE", "CT_SCAN", "BLOOD_BANK", "ICU", "SURGERY"]\'::jsonb',
            name="suggested_capabilities",
        ),
        CheckConstraint(
            "status IN ('COMPLETED', 'FALLBACK', 'FAILED')",
            name="status",
        ),
        CheckConstraint(
            "urgency_level IN ('UNKNOWN', 'LOW', 'MEDIUM', 'HIGH', 'CRITICAL')",
            name="urgency_level",
        ),
    )

    id = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid4)
    incident_id = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("incidents.id"),
        nullable=False,
        index=True,
    )
    model_name = mapped_column(VARCHAR(100), nullable=False)
    urgency_level = mapped_column(VARCHAR(20), nullable=False)
    incident_summary = mapped_column(TEXT, nullable=False)
    suggested_capabilities = mapped_column(JSONB(none_as_null=True), nullable=False)
    uncertainty_notes = mapped_column(TEXT, nullable=False)
    translated_summary = mapped_column(JSONB(none_as_null=True))
    raw_response = mapped_column(JSONB(none_as_null=True))
    status = mapped_column(VARCHAR(30), nullable=False)
    created_at = mapped_column(
        TIMESTAMP(timezone=True),
        nullable=False,
        server_default=func.now(),
    )

    incident = relationship(
        "Incident",
        back_populates="ai_assessments",
    )
