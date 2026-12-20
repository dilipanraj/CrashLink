# CrashLink V3 data dictionary

[ER diagram](ER_DIAGRAM.md) · All foreign keys reference the target table’s `id`.

SQLAlchemy models and Alembic migrations are authoritative; keep schema.sql, seed.sql and data dictionary aligned. All primary keys UUID, times UTC; required columns NOT NULL unless marked nullable or a lifecycle timestamp that has not occurred. Set appropriate defaults for booleans and timestamps. FK means foreign key. Use PostgreSQL JSONB, numeric precision and database constraints. Use mapped attribute event_metadata/audit_metadata for SQL column metadata to avoid SQLAlchemy reserved attribute collisions.

## 01 · users

| Column | Type and constraints |
| --- | --- |
| `id` | UUID PK FK auth.users |
| `full_name` | VARCHAR(120) |
| `email` | VARCHAR(255) UNIQUE |
| `phone` | VARCHAR(20) nullable |
| `role` | VARCHAR(30) |
| `blood_group` | VARCHAR(10) nullable |
| `medical_notes` | TEXT nullable |
| `preferred_language` | VARCHAR(5) default en |
| `is_active` | BOOLEAN |
| `created_at` | TIMESTAMPTZ |
| `updated_at` | TIMESTAMPTZ |

The 16 application tables contain 169 columns at proposed revision `0002_incident_location` (167 at `0001_crashlink`) and 23 foreign keys including the external reference to `auth.users(id)`. This reference uses ON DELETE RESTRICT and is DEFERRABLE INITIALLY IMMEDIATE. Supabase owns the identity and its UUID. A profile cannot survive commit without a matching identity.

Roles: VICTIM, RESPONDER, AMBULANCE_DRIVER, HOSPITAL_STAFF, ADMIN. Public sign-up creates only VICTIM; never accept privilege from client metadata. A victim may report as a witness.

## 02 · emergency_contacts

| Column | Type and constraints |
| --- | --- |
| `id` | UUID PK |
| `user_id` | UUID FK users |
| `name` | VARCHAR(120) |
| `phone` | VARCHAR(20) |
| `relationship` | VARCHAR(50) |
| `is_primary` | BOOLEAN |
| `created_at` | TIMESTAMPTZ |


## 03 · devices

| Column | Type and constraints |
| --- | --- |
| `id` | UUID PK |
| `user_id` | UUID FK users |
| `device_name` | VARCHAR(120) |
| `platform` | VARCHAR(30) |
| `push_token` | TEXT nullable |
| `last_seen_at` | TIMESTAMPTZ |
| `created_at` | TIMESTAMPTZ |


## 04 · incidents

| Column | Type and constraints |
| --- | --- |
| `id` | UUID PK |
| `incident_code` | VARCHAR(30) UNIQUE |
| `reported_by` | UUID FK users |
| `victim_user_id` | UUID nullable FK users |
| `incident_type` | VARCHAR(30) |
| `source` | VARCHAR(30) |
| `latitude` | DOUBLE PRECISION nullable |
| `longitude` | DOUBLE PRECISION nullable |
| `gps_accuracy` | DOUBLE PRECISION nullable |
| `location_name` | VARCHAR(255) nullable |
| `landmark` | VARCHAR(255) nullable |
| `description` | TEXT nullable |
| `reported_victim_count` | INTEGER nullable |
| `severity_score` | INTEGER nullable |
| `severity_level` | VARCHAR(20) nullable |
| `severity_reasons` | JSONB |
| `sensor_summary` | JSONB nullable |
| `status` | VARCHAR(30) |
| `demo_mode` | BOOLEAN default true |
| `is_synthetic` | BOOLEAN default false |
| `idempotency_key` | VARCHAR(100) UNIQUE |
| `detected_at` | TIMESTAMPTZ |
| `confirmed_at` | TIMESTAMPTZ nullable |
| `resolved_at` | TIMESTAMPTZ nullable |
| `created_at` | TIMESTAMPTZ |
| `updated_at` | TIMESTAMPTZ |
| `location_source` | VARCHAR(20) |
| `location_recorded_at` | TIMESTAMPTZ nullable |

Coordinates must be paired. GPS requires a fix timestamp and permits measured accuracy. MANUAL requires explicit confirmation time and no accuracy. UNAVAILABLE has no coordinates, time or accuracy. LEGACY preserves previous coordinates and accuracy without inferring capture time. Its transitional database default is not a permitted API input.

Source: MANUAL_SOS, SIMULATED_CRASH, WITNESS_REPORT. Type: ROAD_ACCIDENT, MEDICAL_EMERGENCY, OTHER_EMERGENCY. Status: POSSIBLE_CRASH, ACTIVE, CANCELLED, RESOLVED. Severity: UNKNOWN, LOW, MEDIUM, HIGH, CRITICAL. Score 0–100 is advisory urgency only. UI may derive richer rescue stage from child records; do not add competing incident status enums.

## 05 · incident_locations

| Column | Type and constraints |
| --- | --- |
| `id` | UUID PK |
| `incident_id` | UUID FK incidents |
| `latitude` | DOUBLE PRECISION |
| `longitude` | DOUBLE PRECISION |
| `accuracy` | DOUBLE PRECISION nullable |
| `recorded_at` | TIMESTAMPTZ |


## 06 · incident_events

| Column | Type and constraints |
| --- | --- |
| `id` | UUID PK |
| `incident_id` | UUID FK incidents |
| `actor_user_id` | UUID nullable FK users |
| `event_type` | VARCHAR(50) |
| `message` | TEXT |
| `metadata` | JSONB |
| `created_at` | TIMESTAMPTZ |


## 07 · alerts

| Column | Type and constraints |
| --- | --- |
| `id` | UUID PK |
| `incident_id` | UUID FK incidents |
| `recipient_user_id` | UUID nullable FK users |
| `recipient_address` | VARCHAR(255) nullable |
| `channel` | VARCHAR(30) |
| `alert_type` | VARCHAR(50) |
| `message` | TEXT |
| `status` | VARCHAR(30) |
| `deduplication_key` | VARCHAR(150) UNIQUE |
| `sent_at` | TIMESTAMPTZ nullable |
| `created_at` | TIMESTAMPTZ |

Channels: IN_APP, MOCK_SMS, TWILIO_TEST. Status: PENDING, SENT, FAILED, SIMULATED. Mock SMS must never appear as delivered real SMS.

## 08 · responders

| Column | Type and constraints |
| --- | --- |
| `id` | UUID PK |
| `user_id` | UUID UNIQUE FK users |
| `skills` | JSONB |
| `verification_status` | VARCHAR(30) |
| `certification_expiry` | DATE nullable |
| `is_available` | BOOLEAN |
| `latitude` | DOUBLE PRECISION nullable |
| `longitude` | DOUBLE PRECISION nullable |
| `location_updated_at` | TIMESTAMPTZ nullable |
| `created_at` | TIMESTAMPTZ |

Verification: PENDING, DEMO_VERIFIED, REJECTED. Skills: FIRST_AID, CPR, BLEEDING_CONTROL, SCENE_SAFETY, EMS_COORDINATION. Demo verification is not actual certification.

## 09 · responder_responses

| Column | Type and constraints |
| --- | --- |
| `id` | UUID PK |
| `incident_id` | UUID FK incidents |
| `responder_id` | UUID FK responders |
| `assigned_role` | VARCHAR(50) nullable |
| `status` | VARCHAR(30) |
| `safety_checklist_confirmed` | BOOLEAN |
| `invited_at` | TIMESTAMPTZ |
| `accepted_at` | TIMESTAMPTZ nullable |
| `arrived_at` | TIMESTAMPTZ nullable |
| `updated_at` | TIMESTAMPTZ |

Status: INVITED, ACCEPTED, DECLINED, ON_MY_WAY, ON_SCENE, NEED_MORE_HELP, COMPLETED, CANCELLED. Unique (incident_id, responder_id).

## 10 · hospitals

| Column | Type and constraints |
| --- | --- |
| `id` | UUID PK |
| `staff_user_id` | UUID nullable FK users |
| `name` | VARCHAR(150) |
| `address` | TEXT |
| `phone` | VARCHAR(20) nullable |
| `latitude` | DOUBLE PRECISION |
| `longitude` | DOUBLE PRECISION |
| `capabilities` | JSONB |
| `is_active` | BOOLEAN |
| `demo_mode` | BOOLEAN |
| `created_at` | TIMESTAMPTZ |

Capabilities: EMERGENCY_DEPARTMENT, TRAUMA_CARE, CT_SCAN, BLOOD_BANK, ICU, SURGERY.

## 11 · hospital_availability

| Column | Type and constraints |
| --- | --- |
| `id` | UUID PK |
| `hospital_id` | UUID UNIQUE FK hospitals |
| `emergency_beds_available` | INTEGER |
| `icu_beds_available` | INTEGER |
| `trauma_team_available` | BOOLEAN |
| `ct_scan_available` | BOOLEAN |
| `blood_bank_available` | BOOLEAN |
| `accepting_patients` | BOOLEAN |
| `updated_at` | TIMESTAMPTZ |


## 12 · hospital_prealerts

| Column | Type and constraints |
| --- | --- |
| `id` | UUID PK |
| `incident_id` | UUID FK incidents |
| `hospital_id` | UUID FK hospitals |
| `status` | VARCHAR(30) |
| `emergency_summary` | TEXT |
| `estimated_arrival_at` | TIMESTAMPTZ nullable |
| `rejection_reason` | TEXT nullable |
| `created_at` | TIMESTAMPTZ |
| `responded_at` | TIMESTAMPTZ nullable |
| `updated_at` | TIMESTAMPTZ |

Status: PENDING, ACCEPTED, REJECTED, PATIENT_ARRIVED, CANCELLED.

## 13 · ambulances

| Column | Type and constraints |
| --- | --- |
| `id` | UUID PK |
| `driver_user_id` | UUID UNIQUE FK users |
| `vehicle_number` | VARCHAR(30) UNIQUE |
| `ambulance_type` | VARCHAR(30) |
| `latitude` | DOUBLE PRECISION nullable |
| `longitude` | DOUBLE PRECISION nullable |
| `status` | VARCHAR(30) |
| `location_updated_at` | TIMESTAMPTZ nullable |
| `demo_mode` | BOOLEAN |
| `created_at` | TIMESTAMPTZ |

Type: BASIC, ADVANCED, DEMO. Status: AVAILABLE, RESERVED, BUSY, OFFLINE.

## 14 · ambulance_dispatches

| Column | Type and constraints |
| --- | --- |
| `id` | UUID PK |
| `incident_id` | UUID FK incidents |
| `ambulance_id` | UUID FK ambulances |
| `hospital_id` | UUID nullable FK hospitals |
| `status` | VARCHAR(30) |
| `estimated_distance_km` | NUMERIC(10,2) nullable |
| `estimated_arrival_minutes` | INTEGER nullable |
| `eta_source` | VARCHAR(30) nullable |
| `assigned_at` | TIMESTAMPTZ |
| `accepted_at` | TIMESTAMPTZ nullable |
| `arrived_at` | TIMESTAMPTZ nullable |
| `patient_picked_up_at` | TIMESTAMPTZ nullable |
| `completed_at` | TIMESTAMPTZ nullable |
| `updated_at` | TIMESTAMPTZ |

Status: REQUESTED, ACCEPTED, DECLINED, EN_ROUTE, ON_SCENE, PATIENT_PICKED_UP, TRANSPORTING, COMPLETED, CANCELLED. Partial unique indexes prevent more than one active dispatch per incident or ambulance.

## 15 · ai_assessments

| Column | Type and constraints |
| --- | --- |
| `id` | UUID PK |
| `incident_id` | UUID FK incidents |
| `model_name` | VARCHAR(100) |
| `urgency_level` | VARCHAR(20) |
| `incident_summary` | TEXT |
| `suggested_capabilities` | JSONB |
| `uncertainty_notes` | TEXT |
| `translated_summary` | JSONB nullable |
| `raw_response` | JSONB nullable |
| `status` | VARCHAR(30) |
| `created_at` | TIMESTAMPTZ |

Status: COMPLETED, FALLBACK, FAILED. No hidden model reasoning; store only validated/sanitized output.

## 16 · audit_logs

| Column | Type and constraints |
| --- | --- |
| `id` | UUID PK |
| `actor_user_id` | UUID nullable FK users |
| `action` | VARCHAR(100) |
| `entity_type` | VARCHAR(50) |
| `entity_id` | UUID nullable |
| `metadata` | JSONB |
| `created_at` | TIMESTAMPTZ |

Application-level append-only; restrict UPDATE/DELETE; no tokens, passwords or unnecessary medical data.

## Relationships and integrity

- users 1:N contacts, devices, reported incidents, audit logs; users 1:0..1 responder profile and ambulance; optional victim FK for witness reporting.
- incidents 1:N locations, events, alerts, AI assessments, prealerts and historical dispatches; incidents M:N responders via responder_responses.
- hospitals 1:1 availability; 1:N prealerts and destination dispatches; ambulances 1:N historical dispatches.
- Index FKs, incident status/created_at/location/demo_mode/is_synthetic, event timestamps, responder/ambulance availability and hospital active status.
- Validate coordinates [-90,90], [-180,180]; nonnegative GPS accuracy, beds and distance; positive reported victim count where supplied; score 0–100; valid enum checks; required IDs and timestamps; no cascading deletion of emergency history.
- Enforce idempotency ownership: a repeated key returns original result only for same authorized reporter and equivalent payload, otherwise conflict. Reserve ambulance and incident transactionally with locks and partial unique indexes; release unit on terminal dispatch states.

Responder assignments use SCENE_SAFETY, TRAINED_FIRST_AID_SUPPORT or EMS_COORDINATION.
