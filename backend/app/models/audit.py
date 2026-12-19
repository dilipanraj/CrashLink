from uuid import uuid4

from sqlalchemy import event
from sqlalchemy import (
    TIMESTAMP,
    VARCHAR,
    ForeignKey,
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


class AuditLog(Base):
    __tablename__ = "audit_logs"

    id = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid4)
    actor_user_id = mapped_column(UUID(as_uuid=True), ForeignKey("users.id"), index=True)
    action = mapped_column(VARCHAR(100), nullable=False)
    entity_type = mapped_column(VARCHAR(50), nullable=False)
    entity_id = mapped_column(UUID(as_uuid=True))
    audit_metadata = mapped_column("metadata", JSONB(none_as_null=True), nullable=False)
    created_at = mapped_column(
        TIMESTAMP(timezone=True),
        nullable=False,
        server_default=func.now(),
    )

    actor = relationship(
        "User",
        back_populates="audit_logs",
    )


@event.listens_for(AuditLog, "before_update")
@event.listens_for(AuditLog, "before_delete")
def _prevent_audit_mutation(mapper, connection, target):
    # Bulk SQL also needs database grants when the schema is deployed.
    raise ValueError("Audit logs are append-only")
