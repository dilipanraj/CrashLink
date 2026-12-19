from uuid import uuid4

from sqlalchemy import (
    BOOLEAN,
    DOUBLE_PRECISION,
    INTEGER,
    NUMERIC,
    TIMESTAMP,
    VARCHAR,
    CheckConstraint,
    ForeignKey,
    Index,
    func,
    text,
    true,
)
from sqlalchemy.dialects.postgresql import (
    UUID,
)
from sqlalchemy.orm import (
    mapped_column,
    relationship,
)

from ..base import Base


class Ambulance(Base):
    __tablename__ = "ambulances"
    __table_args__ = (
        CheckConstraint(
            "ambulance_type IN ('BASIC', 'ADVANCED', 'DEMO')",
            name="ambulance_type",
        ),
        CheckConstraint(
            "status IN ('AVAILABLE', 'RESERVED', 'BUSY', 'OFFLINE')",
            name="status",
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
    driver_user_id = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("users.id"),
        nullable=False,
        unique=True,
    )
    vehicle_number = mapped_column(VARCHAR(30), nullable=False, unique=True)
    ambulance_type = mapped_column(VARCHAR(30), nullable=False)
    latitude = mapped_column(DOUBLE_PRECISION)
    longitude = mapped_column(DOUBLE_PRECISION)
    status = mapped_column(VARCHAR(30), nullable=False, index=True)
    location_updated_at = mapped_column(TIMESTAMP(timezone=True))
    demo_mode = mapped_column(BOOLEAN, nullable=False, server_default=true())
    created_at = mapped_column(
        TIMESTAMP(timezone=True),
        nullable=False,
        server_default=func.now(),
    )

    driver = relationship(
        "User",
        back_populates="ambulance",
    )
    ambulance_dispatches = relationship(
        "AmbulanceDispatch",
        back_populates="ambulance",
        passive_deletes="all",
    )


class AmbulanceDispatch(Base):
    __tablename__ = "ambulance_dispatches"
    __table_args__ = (
        CheckConstraint(
            "status IN ('REQUESTED', 'ACCEPTED', 'DECLINED', 'EN_ROUTE', 'ON_SCENE', 'PATIENT_PICKED_UP', 'TRANSPORTING', 'COMPLETED', 'CANCELLED')",
            name="status",
        ),
        Index(
            "uq_active_dispatch_incident_id",
            "incident_id",
            unique=True,
            postgresql_where=text("status NOT IN ('DECLINED', 'CANCELLED', 'COMPLETED')"),
        ),
        Index(
            "uq_active_dispatch_ambulance_id",
            "ambulance_id",
            unique=True,
            postgresql_where=text("status NOT IN ('DECLINED', 'CANCELLED', 'COMPLETED')"),
        ),
        CheckConstraint(
            "estimated_distance_km >= 0 AND estimated_distance_km <> 'NaN'",
            name="estimated_distance_km",
        ),
    )

    id = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid4)
    incident_id = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("incidents.id"),
        nullable=False,
        index=True,
    )
    ambulance_id = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("ambulances.id"),
        nullable=False,
        index=True,
    )
    hospital_id = mapped_column(UUID(as_uuid=True), ForeignKey("hospitals.id"), index=True)
    status = mapped_column(VARCHAR(30), nullable=False)
    estimated_distance_km = mapped_column(NUMERIC(10,2))
    estimated_arrival_minutes = mapped_column(INTEGER)
    eta_source = mapped_column(VARCHAR(30))
    assigned_at = mapped_column(
        TIMESTAMP(timezone=True),
        nullable=False,
        server_default=func.now(),
    )
    accepted_at = mapped_column(TIMESTAMP(timezone=True))
    arrived_at = mapped_column(TIMESTAMP(timezone=True))
    patient_picked_up_at = mapped_column(TIMESTAMP(timezone=True))
    completed_at = mapped_column(TIMESTAMP(timezone=True))
    updated_at = mapped_column(
        TIMESTAMP(timezone=True),
        nullable=False,
        server_default=func.now(),
        onupdate=func.now(),
    )

    incident = relationship(
        "Incident",
        back_populates="ambulance_dispatches",
    )
    ambulance = relationship(
        "Ambulance",
        back_populates="ambulance_dispatches",
    )
    hospital = relationship(
        "Hospital",
        back_populates="ambulance_dispatches",
    )
