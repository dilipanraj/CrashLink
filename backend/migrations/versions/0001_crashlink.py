"""Initial CrashLink application schema. Supabase identities remain externally managed."""

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision = "0001_crashlink"
down_revision = None
branch_labels = None
depends_on = None

# Frozen dependency order. PostgreSQL removes table-local indexes and policies on drop.
TABLES = (
    "users",
    "ambulances",
    "audit_logs",
    "devices",
    "emergency_contacts",
    "hospitals",
    "incidents",
    "responders",
    "ai_assessments",
    "alerts",
    "ambulance_dispatches",
    "hospital_availability",
    "hospital_prealerts",
    "incident_events",
    "incident_locations",
    "responder_responses",
)

def upgrade() -> None:
    op.create_table('users',
        sa.Column('id', sa.UUID(), nullable=False),
        sa.Column('full_name', sa.VARCHAR(length=120), nullable=False),
        sa.Column('email', sa.VARCHAR(length=255), nullable=False),
        sa.Column('phone', sa.VARCHAR(length=20), nullable=True),
        sa.Column('role', sa.VARCHAR(length=30), server_default='VICTIM', nullable=False),
        sa.Column('blood_group', sa.VARCHAR(length=10), nullable=True),
        sa.Column('medical_notes', sa.TEXT(), nullable=True),
        sa.Column('preferred_language', sa.VARCHAR(length=5), server_default='en', nullable=False),
        sa.Column('is_active', sa.BOOLEAN(), server_default=sa.text('true'), nullable=False),
        sa.Column('created_at', sa.TIMESTAMP(timezone=True), server_default=sa.text('now()'), nullable=False),
        sa.Column('updated_at', sa.TIMESTAMP(timezone=True), server_default=sa.text('now()'), nullable=False),
        sa.CheckConstraint("role IN ('VICTIM', 'RESPONDER', 'AMBULANCE_DRIVER', 'HOSPITAL_STAFF', 'ADMIN')", name=op.f('ck_users_role')),
        sa.ForeignKeyConstraint(['id'], ['auth.users.id'], name=op.f('fk_users_id_users'),
                            ondelete='RESTRICT', deferrable=True, initially='IMMEDIATE'),
    sa.PrimaryKeyConstraint('id', name=op.f('pk_users')),
        sa.UniqueConstraint('email', name=op.f('uq_users_email'))
    )
    op.create_table('ambulances',
        sa.Column('id', sa.UUID(), nullable=False),
        sa.Column('driver_user_id', sa.UUID(), nullable=False),
        sa.Column('vehicle_number', sa.VARCHAR(length=30), nullable=False),
        sa.Column('ambulance_type', sa.VARCHAR(length=30), nullable=False),
        sa.Column('latitude', sa.DOUBLE_PRECISION(), nullable=True),
        sa.Column('longitude', sa.DOUBLE_PRECISION(), nullable=True),
        sa.Column('status', sa.VARCHAR(length=30), nullable=False),
        sa.Column('location_updated_at', sa.TIMESTAMP(timezone=True), nullable=True),
        sa.Column('demo_mode', sa.BOOLEAN(), server_default=sa.text('true'), nullable=False),
        sa.Column('created_at', sa.TIMESTAMP(timezone=True), server_default=sa.text('now()'), nullable=False),
        sa.CheckConstraint("ambulance_type IN ('BASIC', 'ADVANCED', 'DEMO')", name=op.f('ck_ambulances_ambulance_type')),
        sa.CheckConstraint("status IN ('AVAILABLE', 'RESERVED', 'BUSY', 'OFFLINE')", name=op.f('ck_ambulances_status')),
        sa.CheckConstraint('latitude BETWEEN -90 AND 90', name=op.f('ck_ambulances_latitude')),
        sa.CheckConstraint('longitude BETWEEN -180 AND 180', name=op.f('ck_ambulances_longitude')),
        sa.ForeignKeyConstraint(['driver_user_id'], ['users.id'], name=op.f('fk_ambulances_driver_user_id_users')),
        sa.PrimaryKeyConstraint('id', name=op.f('pk_ambulances')),
        sa.UniqueConstraint('driver_user_id', name=op.f('uq_ambulances_driver_user_id')),
        sa.UniqueConstraint('vehicle_number', name=op.f('uq_ambulances_vehicle_number'))
    )
    op.create_index(op.f('ix_ambulances_status'), 'ambulances', ['status'], unique=False)
    op.create_table('audit_logs',
        sa.Column('id', sa.UUID(), nullable=False),
        sa.Column('actor_user_id', sa.UUID(), nullable=True),
        sa.Column('action', sa.VARCHAR(length=100), nullable=False),
        sa.Column('entity_type', sa.VARCHAR(length=50), nullable=False),
        sa.Column('entity_id', sa.UUID(), nullable=True),
        sa.Column('metadata', postgresql.JSONB(none_as_null=True, astext_type=sa.Text()), nullable=False),
        sa.Column('created_at', sa.TIMESTAMP(timezone=True), server_default=sa.text('now()'), nullable=False),
        sa.ForeignKeyConstraint(['actor_user_id'], ['users.id'], name=op.f('fk_audit_logs_actor_user_id_users')),
        sa.PrimaryKeyConstraint('id', name=op.f('pk_audit_logs'))
    )
    op.create_index(op.f('ix_audit_logs_actor_user_id'), 'audit_logs', ['actor_user_id'], unique=False)
    op.create_table('devices',
        sa.Column('id', sa.UUID(), nullable=False),
        sa.Column('user_id', sa.UUID(), nullable=False),
        sa.Column('device_name', sa.VARCHAR(length=120), nullable=False),
        sa.Column('platform', sa.VARCHAR(length=30), nullable=False),
        sa.Column('push_token', sa.TEXT(), nullable=True),
        sa.Column('last_seen_at', sa.TIMESTAMP(timezone=True), server_default=sa.text('now()'), nullable=False),
        sa.Column('created_at', sa.TIMESTAMP(timezone=True), server_default=sa.text('now()'), nullable=False),
        sa.ForeignKeyConstraint(['user_id'], ['users.id'], name=op.f('fk_devices_user_id_users')),
        sa.PrimaryKeyConstraint('id', name=op.f('pk_devices'))
    )
    op.create_index(op.f('ix_devices_user_id'), 'devices', ['user_id'], unique=False)
    op.create_table('emergency_contacts',
        sa.Column('id', sa.UUID(), nullable=False),
        sa.Column('user_id', sa.UUID(), nullable=False),
        sa.Column('name', sa.VARCHAR(length=120), nullable=False),
        sa.Column('phone', sa.VARCHAR(length=20), nullable=False),
        sa.Column('relationship', sa.VARCHAR(length=50), nullable=False),
        sa.Column('is_primary', sa.BOOLEAN(), server_default=sa.text('false'), nullable=False),
        sa.Column('created_at', sa.TIMESTAMP(timezone=True), server_default=sa.text('now()'), nullable=False),
        sa.ForeignKeyConstraint(['user_id'], ['users.id'], name=op.f('fk_emergency_contacts_user_id_users')),
        sa.PrimaryKeyConstraint('id', name=op.f('pk_emergency_contacts'))
    )
    op.create_index(op.f('ix_emergency_contacts_user_id'), 'emergency_contacts', ['user_id'], unique=False)
    op.create_table('hospitals',
        sa.Column('id', sa.UUID(), nullable=False),
        sa.Column('staff_user_id', sa.UUID(), nullable=True),
        sa.Column('name', sa.VARCHAR(length=150), nullable=False),
        sa.Column('address', sa.TEXT(), nullable=False),
        sa.Column('phone', sa.VARCHAR(length=20), nullable=True),
        sa.Column('latitude', sa.DOUBLE_PRECISION(), nullable=False),
        sa.Column('longitude', sa.DOUBLE_PRECISION(), nullable=False),
        sa.Column('capabilities', postgresql.JSONB(none_as_null=True, astext_type=sa.Text()), nullable=False),
        sa.Column('is_active', sa.BOOLEAN(), server_default=sa.text('true'), nullable=False),
        sa.Column('demo_mode', sa.BOOLEAN(), server_default=sa.text('true'), nullable=False),
        sa.Column('created_at', sa.TIMESTAMP(timezone=True), server_default=sa.text('now()'), nullable=False),
        sa.CheckConstraint('jsonb_typeof(capabilities) = \'array\' AND capabilities <@ \'["EMERGENCY_DEPARTMENT", "TRAUMA_CARE", "CT_SCAN", "BLOOD_BANK", "ICU", "SURGERY"]\'::jsonb', name=op.f('ck_hospitals_capabilities')),
        sa.CheckConstraint('latitude BETWEEN -90 AND 90', name=op.f('ck_hospitals_latitude')),
        sa.CheckConstraint('longitude BETWEEN -180 AND 180', name=op.f('ck_hospitals_longitude')),
        sa.ForeignKeyConstraint(['staff_user_id'], ['users.id'], name=op.f('fk_hospitals_staff_user_id_users')),
        sa.PrimaryKeyConstraint('id', name=op.f('pk_hospitals'))
    )
    op.create_index(op.f('ix_hospitals_is_active'), 'hospitals', ['is_active'], unique=False)
    op.create_index(op.f('ix_hospitals_staff_user_id'), 'hospitals', ['staff_user_id'], unique=False)
    op.create_table('incidents',
        sa.Column('id', sa.UUID(), nullable=False),
        sa.Column('incident_code', sa.VARCHAR(length=30), nullable=False),
        sa.Column('reported_by', sa.UUID(), nullable=False),
        sa.Column('victim_user_id', sa.UUID(), nullable=True),
        sa.Column('incident_type', sa.VARCHAR(length=30), nullable=False),
        sa.Column('source', sa.VARCHAR(length=30), nullable=False),
        sa.Column('latitude', sa.DOUBLE_PRECISION(), nullable=False),
        sa.Column('longitude', sa.DOUBLE_PRECISION(), nullable=False),
        sa.Column('gps_accuracy', sa.DOUBLE_PRECISION(), nullable=True),
        sa.Column('location_name', sa.VARCHAR(length=255), nullable=True),
        sa.Column('landmark', sa.VARCHAR(length=255), nullable=True),
        sa.Column('description', sa.TEXT(), nullable=True),
        sa.Column('reported_victim_count', sa.INTEGER(), nullable=True),
        sa.Column('severity_score', sa.INTEGER(), nullable=True),
        sa.Column('severity_level', sa.VARCHAR(length=20), nullable=True),
        sa.Column('severity_reasons', postgresql.JSONB(none_as_null=True, astext_type=sa.Text()), nullable=False),
        sa.Column('sensor_summary', postgresql.JSONB(none_as_null=True, astext_type=sa.Text()), nullable=True),
        sa.Column('status', sa.VARCHAR(length=30), nullable=False),
        sa.Column('demo_mode', sa.BOOLEAN(), server_default=sa.text('true'), nullable=False),
        sa.Column('is_synthetic', sa.BOOLEAN(), server_default=sa.text('false'), nullable=False),
        sa.Column('idempotency_key', sa.VARCHAR(length=100), nullable=False),
        sa.Column('detected_at', sa.TIMESTAMP(timezone=True), server_default=sa.text('now()'), nullable=False),
        sa.Column('confirmed_at', sa.TIMESTAMP(timezone=True), nullable=True),
        sa.Column('resolved_at', sa.TIMESTAMP(timezone=True), nullable=True),
        sa.Column('created_at', sa.TIMESTAMP(timezone=True), server_default=sa.text('now()'), nullable=False),
        sa.Column('updated_at', sa.TIMESTAMP(timezone=True), server_default=sa.text('now()'), nullable=False),
        sa.CheckConstraint("gps_accuracy >= 0 AND gps_accuracy < 'Infinity'", name=op.f('ck_incidents_gps_accuracy')),
        sa.CheckConstraint("incident_type IN ('ROAD_ACCIDENT', 'MEDICAL_EMERGENCY', 'OTHER_EMERGENCY')", name=op.f('ck_incidents_incident_type')),
        sa.CheckConstraint("severity_level IN ('UNKNOWN', 'LOW', 'MEDIUM', 'HIGH', 'CRITICAL')", name=op.f('ck_incidents_severity_level')),
        sa.CheckConstraint("source IN ('MANUAL_SOS', 'SIMULATED_CRASH', 'WITNESS_REPORT')", name=op.f('ck_incidents_source')),
        sa.CheckConstraint("status IN ('POSSIBLE_CRASH', 'ACTIVE', 'CANCELLED', 'RESOLVED')", name=op.f('ck_incidents_status')),
        sa.CheckConstraint('latitude BETWEEN -90 AND 90', name=op.f('ck_incidents_latitude')),
        sa.CheckConstraint('longitude BETWEEN -180 AND 180', name=op.f('ck_incidents_longitude')),
        sa.CheckConstraint('reported_victim_count > 0', name=op.f('ck_incidents_reported_victim_count')),
        sa.CheckConstraint('severity_score BETWEEN 0 AND 100', name=op.f('ck_incidents_severity_score')),
        sa.ForeignKeyConstraint(['reported_by'], ['users.id'], name=op.f('fk_incidents_reported_by_users')),
        sa.ForeignKeyConstraint(['victim_user_id'], ['users.id'], name=op.f('fk_incidents_victim_user_id_users')),
        sa.PrimaryKeyConstraint('id', name=op.f('pk_incidents')),
        sa.UniqueConstraint('idempotency_key', name=op.f('uq_incidents_idempotency_key')),
        sa.UniqueConstraint('incident_code', name=op.f('uq_incidents_incident_code'))
    )
    op.create_index(op.f('ix_incidents_created_at'), 'incidents', ['created_at'], unique=False)
    op.create_index(op.f('ix_incidents_demo_mode'), 'incidents', ['demo_mode'], unique=False)
    op.create_index(op.f('ix_incidents_is_synthetic'), 'incidents', ['is_synthetic'], unique=False)
    op.create_index('ix_incidents_location', 'incidents', ['latitude', 'longitude'], unique=False)
    op.create_index(op.f('ix_incidents_reported_by'), 'incidents', ['reported_by'], unique=False)
    op.create_index(op.f('ix_incidents_status'), 'incidents', ['status'], unique=False)
    op.create_index(op.f('ix_incidents_victim_user_id'), 'incidents', ['victim_user_id'], unique=False)
    op.create_table('responders',
        sa.Column('id', sa.UUID(), nullable=False),
        sa.Column('user_id', sa.UUID(), nullable=False),
        sa.Column('skills', postgresql.JSONB(none_as_null=True, astext_type=sa.Text()), nullable=False),
        sa.Column('verification_status', sa.VARCHAR(length=30), nullable=False),
        sa.Column('certification_expiry', sa.DATE(), nullable=True),
        sa.Column('is_available', sa.BOOLEAN(), server_default=sa.text('false'), nullable=False),
        sa.Column('latitude', sa.DOUBLE_PRECISION(), nullable=True),
        sa.Column('longitude', sa.DOUBLE_PRECISION(), nullable=True),
        sa.Column('location_updated_at', sa.TIMESTAMP(timezone=True), nullable=True),
        sa.Column('created_at', sa.TIMESTAMP(timezone=True), server_default=sa.text('now()'), nullable=False),
        sa.CheckConstraint("verification_status IN ('PENDING', 'DEMO_VERIFIED', 'REJECTED')", name=op.f('ck_responders_verification_status')),
        sa.CheckConstraint('jsonb_typeof(skills) = \'array\' AND skills <@ \'["FIRST_AID", "CPR", "BLEEDING_CONTROL", "SCENE_SAFETY", "EMS_COORDINATION"]\'::jsonb', name=op.f('ck_responders_skills')),
        sa.CheckConstraint('latitude BETWEEN -90 AND 90', name=op.f('ck_responders_latitude')),
        sa.CheckConstraint('longitude BETWEEN -180 AND 180', name=op.f('ck_responders_longitude')),
        sa.ForeignKeyConstraint(['user_id'], ['users.id'], name=op.f('fk_responders_user_id_users')),
        sa.PrimaryKeyConstraint('id', name=op.f('pk_responders')),
        sa.UniqueConstraint('user_id', name=op.f('uq_responders_user_id'))
    )
    op.create_index(op.f('ix_responders_is_available'), 'responders', ['is_available'], unique=False)
    op.create_table('ai_assessments',
        sa.Column('id', sa.UUID(), nullable=False),
        sa.Column('incident_id', sa.UUID(), nullable=False),
        sa.Column('model_name', sa.VARCHAR(length=100), nullable=False),
        sa.Column('urgency_level', sa.VARCHAR(length=20), nullable=False),
        sa.Column('incident_summary', sa.TEXT(), nullable=False),
        sa.Column('suggested_capabilities', postgresql.JSONB(none_as_null=True, astext_type=sa.Text()), nullable=False),
        sa.Column('uncertainty_notes', sa.TEXT(), nullable=False),
        sa.Column('translated_summary', postgresql.JSONB(none_as_null=True, astext_type=sa.Text()), nullable=True),
        sa.Column('raw_response', postgresql.JSONB(none_as_null=True, astext_type=sa.Text()), nullable=True),
        sa.Column('status', sa.VARCHAR(length=30), nullable=False),
        sa.Column('created_at', sa.TIMESTAMP(timezone=True), server_default=sa.text('now()'), nullable=False),
        sa.CheckConstraint("status IN ('COMPLETED', 'FALLBACK', 'FAILED')", name=op.f('ck_ai_assessments_status')),
        sa.CheckConstraint("urgency_level IN ('UNKNOWN', 'LOW', 'MEDIUM', 'HIGH', 'CRITICAL')", name=op.f('ck_ai_assessments_urgency_level')),
        sa.CheckConstraint('jsonb_typeof(suggested_capabilities) = \'array\' AND suggested_capabilities <@ \'["EMERGENCY_DEPARTMENT", "TRAUMA_CARE", "CT_SCAN", "BLOOD_BANK", "ICU", "SURGERY"]\'::jsonb', name=op.f('ck_ai_assessments_suggested_capabilities')),
        sa.ForeignKeyConstraint(['incident_id'], ['incidents.id'], name=op.f('fk_ai_assessments_incident_id_incidents')),
        sa.PrimaryKeyConstraint('id', name=op.f('pk_ai_assessments'))
    )
    op.create_index(op.f('ix_ai_assessments_incident_id'), 'ai_assessments', ['incident_id'], unique=False)
    op.create_table('alerts',
        sa.Column('id', sa.UUID(), nullable=False),
        sa.Column('incident_id', sa.UUID(), nullable=False),
        sa.Column('recipient_user_id', sa.UUID(), nullable=True),
        sa.Column('recipient_address', sa.VARCHAR(length=255), nullable=True),
        sa.Column('channel', sa.VARCHAR(length=30), nullable=False),
        sa.Column('alert_type', sa.VARCHAR(length=50), nullable=False),
        sa.Column('message', sa.TEXT(), nullable=False),
        sa.Column('status', sa.VARCHAR(length=30), nullable=False),
        sa.Column('deduplication_key', sa.VARCHAR(length=150), nullable=False),
        sa.Column('sent_at', sa.TIMESTAMP(timezone=True), nullable=True),
        sa.Column('created_at', sa.TIMESTAMP(timezone=True), server_default=sa.text('now()'), nullable=False),
        sa.CheckConstraint("channel IN ('IN_APP', 'MOCK_SMS', 'TWILIO_TEST')", name=op.f('ck_alerts_channel')),
        sa.CheckConstraint("status IN ('PENDING', 'SENT', 'FAILED', 'SIMULATED')", name=op.f('ck_alerts_status')),
        sa.ForeignKeyConstraint(['incident_id'], ['incidents.id'], name=op.f('fk_alerts_incident_id_incidents')),
        sa.ForeignKeyConstraint(['recipient_user_id'], ['users.id'], name=op.f('fk_alerts_recipient_user_id_users')),
        sa.PrimaryKeyConstraint('id', name=op.f('pk_alerts')),
        sa.UniqueConstraint('deduplication_key', name=op.f('uq_alerts_deduplication_key'))
    )
    op.create_index(op.f('ix_alerts_incident_id'), 'alerts', ['incident_id'], unique=False)
    op.create_index(op.f('ix_alerts_recipient_user_id'), 'alerts', ['recipient_user_id'], unique=False)
    op.create_table('ambulance_dispatches',
        sa.Column('id', sa.UUID(), nullable=False),
        sa.Column('incident_id', sa.UUID(), nullable=False),
        sa.Column('ambulance_id', sa.UUID(), nullable=False),
        sa.Column('hospital_id', sa.UUID(), nullable=True),
        sa.Column('status', sa.VARCHAR(length=30), nullable=False),
        sa.Column('estimated_distance_km', sa.NUMERIC(precision=10, scale=2), nullable=True),
        sa.Column('estimated_arrival_minutes', sa.INTEGER(), nullable=True),
        sa.Column('eta_source', sa.VARCHAR(length=30), nullable=True),
        sa.Column('assigned_at', sa.TIMESTAMP(timezone=True), server_default=sa.text('now()'), nullable=False),
        sa.Column('accepted_at', sa.TIMESTAMP(timezone=True), nullable=True),
        sa.Column('arrived_at', sa.TIMESTAMP(timezone=True), nullable=True),
        sa.Column('patient_picked_up_at', sa.TIMESTAMP(timezone=True), nullable=True),
        sa.Column('completed_at', sa.TIMESTAMP(timezone=True), nullable=True),
        sa.Column('updated_at', sa.TIMESTAMP(timezone=True), server_default=sa.text('now()'), nullable=False),
        sa.CheckConstraint("estimated_distance_km >= 0 AND estimated_distance_km <> 'NaN'", name=op.f('ck_ambulance_dispatches_estimated_distance_km')),
        sa.CheckConstraint("status IN ('REQUESTED', 'ACCEPTED', 'DECLINED', 'EN_ROUTE', 'ON_SCENE', 'PATIENT_PICKED_UP', 'TRANSPORTING', 'COMPLETED', 'CANCELLED')", name=op.f('ck_ambulance_dispatches_status')),
        sa.ForeignKeyConstraint(['ambulance_id'], ['ambulances.id'], name=op.f('fk_ambulance_dispatches_ambulance_id_ambulances')),
        sa.ForeignKeyConstraint(['hospital_id'], ['hospitals.id'], name=op.f('fk_ambulance_dispatches_hospital_id_hospitals')),
        sa.ForeignKeyConstraint(['incident_id'], ['incidents.id'], name=op.f('fk_ambulance_dispatches_incident_id_incidents')),
        sa.PrimaryKeyConstraint('id', name=op.f('pk_ambulance_dispatches'))
    )
    op.create_index(op.f('ix_ambulance_dispatches_ambulance_id'), 'ambulance_dispatches', ['ambulance_id'], unique=False)
    op.create_index(op.f('ix_ambulance_dispatches_hospital_id'), 'ambulance_dispatches', ['hospital_id'], unique=False)
    op.create_index(op.f('ix_ambulance_dispatches_incident_id'), 'ambulance_dispatches', ['incident_id'], unique=False)
    op.create_index('uq_active_dispatch_ambulance_id', 'ambulance_dispatches', ['ambulance_id'], unique=True, postgresql_where=sa.text("status NOT IN ('DECLINED', 'CANCELLED', 'COMPLETED')"))
    op.create_index('uq_active_dispatch_incident_id', 'ambulance_dispatches', ['incident_id'], unique=True, postgresql_where=sa.text("status NOT IN ('DECLINED', 'CANCELLED', 'COMPLETED')"))
    op.create_table('hospital_availability',
        sa.Column('id', sa.UUID(), nullable=False),
        sa.Column('hospital_id', sa.UUID(), nullable=False),
        sa.Column('emergency_beds_available', sa.INTEGER(), nullable=False),
        sa.Column('icu_beds_available', sa.INTEGER(), nullable=False),
        sa.Column('trauma_team_available', sa.BOOLEAN(), server_default=sa.text('false'), nullable=False),
        sa.Column('ct_scan_available', sa.BOOLEAN(), server_default=sa.text('false'), nullable=False),
        sa.Column('blood_bank_available', sa.BOOLEAN(), server_default=sa.text('false'), nullable=False),
        sa.Column('accepting_patients', sa.BOOLEAN(), server_default=sa.text('false'), nullable=False),
        sa.Column('updated_at', sa.TIMESTAMP(timezone=True), server_default=sa.text('now()'), nullable=False),
        sa.CheckConstraint('emergency_beds_available >= 0', name=op.f('ck_hospital_availability_emergency_beds_available')),
        sa.CheckConstraint('icu_beds_available >= 0', name=op.f('ck_hospital_availability_icu_beds_available')),
        sa.ForeignKeyConstraint(['hospital_id'], ['hospitals.id'], name=op.f('fk_hospital_availability_hospital_id_hospitals')),
        sa.PrimaryKeyConstraint('id', name=op.f('pk_hospital_availability')),
        sa.UniqueConstraint('hospital_id', name=op.f('uq_hospital_availability_hospital_id'))
    )
    op.create_table('hospital_prealerts',
        sa.Column('id', sa.UUID(), nullable=False),
        sa.Column('incident_id', sa.UUID(), nullable=False),
        sa.Column('hospital_id', sa.UUID(), nullable=False),
        sa.Column('status', sa.VARCHAR(length=30), nullable=False),
        sa.Column('emergency_summary', sa.TEXT(), nullable=False),
        sa.Column('estimated_arrival_at', sa.TIMESTAMP(timezone=True), nullable=True),
        sa.Column('rejection_reason', sa.TEXT(), nullable=True),
        sa.Column('created_at', sa.TIMESTAMP(timezone=True), server_default=sa.text('now()'), nullable=False),
        sa.Column('responded_at', sa.TIMESTAMP(timezone=True), nullable=True),
        sa.Column('updated_at', sa.TIMESTAMP(timezone=True), server_default=sa.text('now()'), nullable=False),
        sa.CheckConstraint("status IN ('PENDING', 'ACCEPTED', 'REJECTED', 'PATIENT_ARRIVED', 'CANCELLED')", name=op.f('ck_hospital_prealerts_status')),
        sa.ForeignKeyConstraint(['hospital_id'], ['hospitals.id'], name=op.f('fk_hospital_prealerts_hospital_id_hospitals')),
        sa.ForeignKeyConstraint(['incident_id'], ['incidents.id'], name=op.f('fk_hospital_prealerts_incident_id_incidents')),
        sa.PrimaryKeyConstraint('id', name=op.f('pk_hospital_prealerts'))
    )
    op.create_index(op.f('ix_hospital_prealerts_hospital_id'), 'hospital_prealerts', ['hospital_id'], unique=False)
    op.create_index(op.f('ix_hospital_prealerts_incident_id'), 'hospital_prealerts', ['incident_id'], unique=False)
    op.create_table('incident_events',
        sa.Column('id', sa.UUID(), nullable=False),
        sa.Column('incident_id', sa.UUID(), nullable=False),
        sa.Column('actor_user_id', sa.UUID(), nullable=True),
        sa.Column('event_type', sa.VARCHAR(length=50), nullable=False),
        sa.Column('message', sa.TEXT(), nullable=False),
        sa.Column('metadata', postgresql.JSONB(none_as_null=True, astext_type=sa.Text()), nullable=False),
        sa.Column('created_at', sa.TIMESTAMP(timezone=True), server_default=sa.text('now()'), nullable=False),
        sa.ForeignKeyConstraint(['actor_user_id'], ['users.id'], name=op.f('fk_incident_events_actor_user_id_users')),
        sa.ForeignKeyConstraint(['incident_id'], ['incidents.id'], name=op.f('fk_incident_events_incident_id_incidents')),
        sa.PrimaryKeyConstraint('id', name=op.f('pk_incident_events'))
    )
    op.create_index(op.f('ix_incident_events_actor_user_id'), 'incident_events', ['actor_user_id'], unique=False)
    op.create_index(op.f('ix_incident_events_created_at'), 'incident_events', ['created_at'], unique=False)
    op.create_index(op.f('ix_incident_events_incident_id'), 'incident_events', ['incident_id'], unique=False)
    op.create_table('incident_locations',
        sa.Column('id', sa.UUID(), nullable=False),
        sa.Column('incident_id', sa.UUID(), nullable=False),
        sa.Column('latitude', sa.DOUBLE_PRECISION(), nullable=False),
        sa.Column('longitude', sa.DOUBLE_PRECISION(), nullable=False),
        sa.Column('accuracy', sa.DOUBLE_PRECISION(), nullable=True),
        sa.Column('recorded_at', sa.TIMESTAMP(timezone=True), server_default=sa.text('now()'), nullable=False),
        sa.CheckConstraint("accuracy >= 0 AND accuracy < 'Infinity'", name=op.f('ck_incident_locations_accuracy')),
        sa.CheckConstraint('latitude BETWEEN -90 AND 90', name=op.f('ck_incident_locations_latitude')),
        sa.CheckConstraint('longitude BETWEEN -180 AND 180', name=op.f('ck_incident_locations_longitude')),
        sa.ForeignKeyConstraint(['incident_id'], ['incidents.id'], name=op.f('fk_incident_locations_incident_id_incidents')),
        sa.PrimaryKeyConstraint('id', name=op.f('pk_incident_locations'))
    )
    op.create_index(op.f('ix_incident_locations_incident_id'), 'incident_locations', ['incident_id'], unique=False)
    op.create_table('responder_responses',
        sa.Column('id', sa.UUID(), nullable=False),
        sa.Column('incident_id', sa.UUID(), nullable=False),
        sa.Column('responder_id', sa.UUID(), nullable=False),
        sa.Column('assigned_role', sa.VARCHAR(length=50), nullable=True),
        sa.Column('status', sa.VARCHAR(length=30), nullable=False),
        sa.Column('safety_checklist_confirmed', sa.BOOLEAN(), server_default=sa.text('false'), nullable=False),
        sa.Column('invited_at', sa.TIMESTAMP(timezone=True), server_default=sa.text('now()'), nullable=False),
        sa.Column('accepted_at', sa.TIMESTAMP(timezone=True), nullable=True),
        sa.Column('arrived_at', sa.TIMESTAMP(timezone=True), nullable=True),
        sa.Column('updated_at', sa.TIMESTAMP(timezone=True), server_default=sa.text('now()'), nullable=False),
        sa.CheckConstraint("assigned_role IN ('SCENE_SAFETY', 'TRAINED_FIRST_AID_SUPPORT', 'EMS_COORDINATION')", name=op.f('ck_responder_responses_assigned_role')),
        sa.CheckConstraint("status IN ('INVITED', 'ACCEPTED', 'DECLINED', 'ON_MY_WAY', 'ON_SCENE', 'NEED_MORE_HELP', 'COMPLETED', 'CANCELLED')", name=op.f('ck_responder_responses_status')),
        sa.ForeignKeyConstraint(['incident_id'], ['incidents.id'], name=op.f('fk_responder_responses_incident_id_incidents')),
        sa.ForeignKeyConstraint(['responder_id'], ['responders.id'], name=op.f('fk_responder_responses_responder_id_responders')),
        sa.PrimaryKeyConstraint('id', name=op.f('pk_responder_responses')),
        sa.UniqueConstraint('incident_id', 'responder_id', name=op.f('uq_responder_responses_incident_id_responder_id'))
    )
    op.create_index(op.f('ix_responder_responses_incident_id'), 'responder_responses', ['incident_id'], unique=False)
    op.create_index(op.f('ix_responder_responses_responder_id'), 'responder_responses', ['responder_id'], unique=False)

    # Run in the same transaction as creation, including Alembic's private ledger.
    for table in (*TABLES, "crashlink_alembic_version"):
        target = f"public.{table}"
        op.execute(f"REVOKE ALL ON TABLE {target} FROM PUBLIC, anon, authenticated, service_role")
        op.execute(f"ALTER TABLE {target} ENABLE ROW LEVEL SECURITY")
        # The ledger survives a rollback to base and has no application policy.
        if table != "crashlink_alembic_version":
            op.execute(
                f"CREATE POLICY deny_browser ON {target} AS RESTRICTIVE "
                "FOR ALL TO anon, authenticated USING (false) WITH CHECK (false)"
            )
        op.execute(f"""
            DO $guard$
            BEGIN
                IF has_table_privilege('anon', '{target}', 'SELECT, INSERT, UPDATE, DELETE, TRUNCATE')
                   OR has_table_privilege('authenticated', '{target}', 'SELECT, INSERT, UPDATE, DELETE, TRUNCATE')
                THEN
                    RAISE EXCEPTION 'Unexpected inherited browser grants';
                END IF;
            END
            $guard$
        """)
        if table != "crashlink_alembic_version":
            _allow_backend(table)


def _allow_backend(table: str) -> None:
    # No account creation or membership changes. Missing role leaves access closed.
    target = f"public.{table}"
    privileges = "SELECT, INSERT"
    if table not in {"audit_logs", "incident_events", "incident_locations", "ai_assessments"}:
        privileges += ", UPDATE"
    if table == "emergency_contacts":
        privileges += ", DELETE"
    policy = (
        "CREATE POLICY audit_read ON public.audit_logs FOR SELECT TO crashlink_runtime USING (true); "
        "CREATE POLICY audit_append ON public.audit_logs FOR INSERT TO crashlink_runtime WITH CHECK (true);"
        if table == "audit_logs" else
        f"CREATE POLICY backend_access ON {target} FOR ALL TO crashlink_runtime USING (true) WITH CHECK (true);"
    )
    op.execute(f"""
        DO $runtime$
        BEGIN
            IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'crashlink_runtime') THEN
                IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'crashlink_runtime'
                           AND (rolsuper OR rolbypassrls OR rolcreaterole OR rolcreatedb))
                   OR pg_has_role('anon', 'crashlink_runtime', 'MEMBER')
                   OR pg_has_role('authenticated', 'crashlink_runtime', 'MEMBER')
                   OR pg_has_role('crashlink_runtime', current_user, 'MEMBER')
                THEN
                    RAISE EXCEPTION 'Unsafe CrashLink runtime role';
                END IF;
                REVOKE ALL ON TABLE {target} FROM crashlink_runtime;
                GRANT {privileges} ON TABLE {target} TO crashlink_runtime;
                {policy}
                IF '{table}' = 'audit_logs' AND has_table_privilege(
                    'crashlink_runtime', '{target}', 'UPDATE, DELETE, TRUNCATE, TRIGGER')
                THEN
                    RAISE EXCEPTION 'Unsafe audit privileges';
                END IF;
            END IF;
        END
        $runtime$
    """)


def downgrade() -> None:
    for table in reversed(TABLES):
        op.drop_table(table, schema="public")
