from uuid import uuid4

from sqlalchemy import (
    BOOLEAN,
    DATE,
    DOUBLE_PRECISION,
    TIMESTAMP,
    VARCHAR,
    CheckConstraint,
    ForeignKey,
    UniqueConstraint,
    false,
    func,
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


class Responder(Base):
    __tablename__ = "responders"
    __table_args__ = (
        CheckConstraint(
            "verification_status IN ('PENDING', 'DEMO_VERIFIED', 'REJECTED')",
            name="verification_status",
        ),
        CheckConstraint(
            'jsonb_typeof(skills) = \'array\' AND skills <@ \'["FIRST_AID", "CPR", "BLEEDING_CONTROL", "SCENE_SAFETY", "EMS_COORDINATION"]\'::jsonb',
            name="skills",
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
    user_id = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("users.id"),
        nullable=False,
        unique=True,
    )
    skills = mapped_column(JSONB(none_as_null=True), nullable=False)
    verification_status = mapped_column(VARCHAR(30), nullable=False)
    certification_expiry = mapped_column(DATE)
    is_available = mapped_column(BOOLEAN, nullable=False, index=True, server_default=false())
    latitude = mapped_column(DOUBLE_PRECISION)
    longitude = mapped_column(DOUBLE_PRECISION)
    location_updated_at = mapped_column(TIMESTAMP(timezone=True))
    created_at = mapped_column(
        TIMESTAMP(timezone=True),
        nullable=False,
        server_default=func.now(),
    )

    user = relationship(
        "User",
        back_populates="responder",
    )
    responder_responses = relationship(
        "ResponderResponse",
        back_populates="responder",
        passive_deletes="all",
    )


class ResponderResponse(Base):
    __tablename__ = "responder_responses"
    __table_args__ = (
        CheckConstraint(
            "status IN ('INVITED', 'ACCEPTED', 'DECLINED', 'ON_MY_WAY', 'ON_SCENE', 'NEED_MORE_HELP', 'COMPLETED', 'CANCELLED')",
            name="status",
        ),
        CheckConstraint(
            "assigned_role IN ('SCENE_SAFETY', 'TRAINED_FIRST_AID_SUPPORT', 'EMS_COORDINATION')",
            name="assigned_role",
        ),
        UniqueConstraint("incident_id", "responder_id"),
    )

    id = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid4)
    incident_id = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("incidents.id"),
        nullable=False,
        index=True,
    )
    responder_id = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("responders.id"),
        nullable=False,
        index=True,
    )
    assigned_role = mapped_column(VARCHAR(50))
    status = mapped_column(VARCHAR(30), nullable=False)
    safety_checklist_confirmed = mapped_column(BOOLEAN, nullable=False, server_default=false())
    invited_at = mapped_column(
        TIMESTAMP(timezone=True),
        nullable=False,
        server_default=func.now(),
    )
    accepted_at = mapped_column(TIMESTAMP(timezone=True))
    arrived_at = mapped_column(TIMESTAMP(timezone=True))
    updated_at = mapped_column(
        TIMESTAMP(timezone=True),
        nullable=False,
        server_default=func.now(),
        onupdate=func.now(),
    )

    incident = relationship(
        "Incident",
        back_populates="responder_responses",
    )
    responder = relationship(
        "Responder",
        back_populates="responder_responses",
    )
