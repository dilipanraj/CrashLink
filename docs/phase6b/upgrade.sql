BEGIN;

SET LOCAL search_path = public;

-- Running upgrade 0001_crashlink -> 0002_incident_location

ALTER TABLE public.incidents ADD COLUMN location_source VARCHAR(20) DEFAULT 'LEGACY' NOT NULL;

ALTER TABLE public.incidents ADD COLUMN location_recorded_at TIMESTAMP WITH TIME ZONE;

ALTER TABLE public.incidents ADD CONSTRAINT ck_incidents_location_source CHECK (location_source IN ('GPS', 'MANUAL', 'UNAVAILABLE', 'LEGACY'));

ALTER TABLE public.incidents ADD CONSTRAINT ck_incidents_coordinate_pair CHECK ((latitude IS NULL) = (longitude IS NULL));

ALTER TABLE public.incidents ADD CONSTRAINT ck_incidents_location_consistency CHECK ((location_source = 'UNAVAILABLE' AND latitude IS NULL AND gps_accuracy IS NULL AND location_recorded_at IS NULL) OR (location_source = 'LEGACY' AND latitude IS NOT NULL AND location_recorded_at IS NULL) OR (location_source IN ('GPS', 'MANUAL') AND latitude IS NOT NULL AND location_recorded_at IS NOT NULL AND isfinite(location_recorded_at) AND (location_source = 'GPS' OR gps_accuracy IS NULL)));

ALTER TABLE public.incidents ALTER COLUMN latitude DROP NOT NULL;

ALTER TABLE public.incidents ALTER COLUMN longitude DROP NOT NULL;

UPDATE public.crashlink_alembic_version SET version_num='0002_incident_location' WHERE public.crashlink_alembic_version.version_num = '0001_crashlink';

COMMIT;
