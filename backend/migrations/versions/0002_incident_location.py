"""Allow an unknown scene without assigning provenance to historical pins."""

from alembic import op
import sqlalchemy as sa

revision = "0002_incident_location"
down_revision = "0001_crashlink"
branch_labels = None
depends_on = None

CHECKS = {
    "location_source": "location_source IN ('GPS', 'MANUAL', 'UNAVAILABLE', 'LEGACY')",
    "coordinate_pair": "(latitude IS NULL) = (longitude IS NULL)",
    "location_consistency": (
        "(location_source = 'UNAVAILABLE' AND latitude IS NULL AND gps_accuracy IS NULL "
        "AND location_recorded_at IS NULL) OR "
        "(location_source = 'LEGACY' AND latitude IS NOT NULL AND location_recorded_at IS NULL) OR "
        "(location_source IN ('GPS', 'MANUAL') AND latitude IS NOT NULL "
        "AND location_recorded_at IS NOT NULL AND isfinite(location_recorded_at) "
        "AND (location_source = 'GPS' OR gps_accuracy IS NULL))"
    ),
}


def upgrade():
    # A constant default classifies old rows without touching updated_at.
    # Retire the compatibility default separately after upgrading all writers.
    op.add_column("incidents", sa.Column("location_source", sa.String(20),
                  nullable=False, server_default="LEGACY"), schema="public")
    op.add_column("incidents", sa.Column("location_recorded_at",
                  sa.DateTime(timezone=True)), schema="public")
    for name, expression in CHECKS.items():
        op.create_check_constraint(op.f("ck_incidents_" + name), "incidents",
                                   expression, schema="public")
    for column in ("latitude", "longitude"):
        op.alter_column("incidents", column, nullable=True, schema="public")


def downgrade():
    # The lock and guard must share the transaction with the following DDL.
    op.execute("LOCK TABLE public.incidents IN ACCESS EXCLUSIVE MODE")
    op.execute("SET LOCAL row_security = off")
    op.execute("""
        DO $guard$
        BEGIN
            IF EXISTS (SELECT FROM public.incidents
                       WHERE location_source IS DISTINCT FROM 'LEGACY'
                          OR location_recorded_at IS NOT NULL
                          OR latitude IS NULL OR longitude IS NULL) THEN
                RAISE EXCEPTION 'Rollback blocked: incident location or provenance would be lost';
            END IF;
        END $guard$
    """)
    for column in ("latitude", "longitude"):
        op.alter_column("incidents", column, nullable=False, schema="public")
    for name in reversed(CHECKS):
        op.drop_constraint(op.f("ck_incidents_" + name), "incidents",
                           schema="public", type_="check")
    for column in ("location_recorded_at", "location_source"):
        op.drop_column("incidents", column, schema="public")
