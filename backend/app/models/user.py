from uuid import uuid4

from sqlalchemy import (
    BOOLEAN,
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
    UUID,
)
from sqlalchemy.orm import (
    mapped_column,
    relationship as orm_relationship,
)

from ..base import Base


# Reference only. Supabase owns this table outside the application metadata.
from sqlalchemy import Column, MetaData, Table

_auth_users = Table("users", MetaData(), Column("id", UUID(), primary_key=True), schema="auth")


class User(Base):
    __tablename__ = "users"
    __table_args__ = (
        CheckConstraint(
            "role IN ('VICTIM', 'RESPONDER', 'AMBULANCE_DRIVER', 'HOSPITAL_STAFF', 'ADMIN')",
            name="role",
        ),
    )

    id = mapped_column(
        UUID(as_uuid=True),
        ForeignKey(_auth_users.c.id, ondelete="RESTRICT", deferrable=True, initially="IMMEDIATE"),
        primary_key=True,
    )
    full_name = mapped_column(VARCHAR(120), nullable=False)
    email = mapped_column(VARCHAR(255), nullable=False, unique=True)
    phone = mapped_column(VARCHAR(20))
    role = mapped_column(VARCHAR(30), nullable=False, server_default="VICTIM")
    blood_group = mapped_column(VARCHAR(10))
    medical_notes = mapped_column(TEXT)
    preferred_language = mapped_column(VARCHAR(5), nullable=False, server_default="en")
    is_active = mapped_column(BOOLEAN, nullable=False, server_default=true())
    created_at = mapped_column(
        TIMESTAMP(timezone=True),
        nullable=False,
        server_default=func.now(),
    )
    updated_at = mapped_column(
        TIMESTAMP(timezone=True),
        nullable=False,
        server_default=func.now(),
        onupdate=func.now(),
    )

    emergency_contacts = orm_relationship(
        "EmergencyContact",
        back_populates="user",
        passive_deletes="all",
    )
    devices = orm_relationship(
        "Device",
        back_populates="user",
        passive_deletes="all",
    )
    reported_incidents = orm_relationship(
        "Incident",
        back_populates="reporter",
        foreign_keys="Incident.reported_by",
        passive_deletes="all",
    )
    victim_incidents = orm_relationship(
        "Incident",
        back_populates="victim",
        foreign_keys="Incident.victim_user_id",
        passive_deletes="all",
    )
    incident_events = orm_relationship(
        "IncidentEvent",
        back_populates="actor",
        passive_deletes="all",
    )
    received_alerts = orm_relationship(
        "Alert",
        back_populates="recipient",
        passive_deletes="all",
    )
    responder = orm_relationship(
        "Responder",
        back_populates="user",
        passive_deletes="all",
        uselist=False,
    )
    hospitals = orm_relationship(
        "Hospital",
        back_populates="staff",
        passive_deletes="all",
    )
    ambulance = orm_relationship(
        "Ambulance",
        back_populates="driver",
        passive_deletes="all",
        uselist=False,
    )
    audit_logs = orm_relationship(
        "AuditLog",
        back_populates="actor",
        passive_deletes="all",
    )


class EmergencyContact(Base):
    __tablename__ = "emergency_contacts"

    id = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid4)
    user_id = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("users.id"),
        nullable=False,
        index=True,
    )
    name = mapped_column(VARCHAR(120), nullable=False)
    phone = mapped_column(VARCHAR(20), nullable=False)
    relationship = mapped_column(VARCHAR(50), nullable=False)
    is_primary = mapped_column(BOOLEAN, nullable=False, server_default=false())
    created_at = mapped_column(
        TIMESTAMP(timezone=True),
        nullable=False,
        server_default=func.now(),
    )

    user = orm_relationship(
        "User",
        back_populates="emergency_contacts",
    )


class Device(Base):
    __tablename__ = "devices"

    id = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid4)
    user_id = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("users.id"),
        nullable=False,
        index=True,
    )
    device_name = mapped_column(VARCHAR(120), nullable=False)
    platform = mapped_column(VARCHAR(30), nullable=False)
    push_token = mapped_column(TEXT)
    last_seen_at = mapped_column(
        TIMESTAMP(timezone=True),
        nullable=False,
        server_default=func.now(),
    )
    created_at = mapped_column(
        TIMESTAMP(timezone=True),
        nullable=False,
        server_default=func.now(),
    )

    user = orm_relationship(
        "User",
        back_populates="devices",
    )
