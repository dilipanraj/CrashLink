BEGIN;

SET LOCAL search_path = public;

-- Running downgrade 0002_incident_location -> 0001_crashlink

LOCK TABLE public.incidents IN ACCESS EXCLUSIVE MODE;

SET LOCAL row_security = off;

DO $guard$
        BEGIN
            IF EXISTS (SELECT FROM public.incidents
                       WHERE location_source IS DISTINCT FROM 'LEGACY'
                          OR location_recorded_at IS NOT NULL
                          OR latitude IS NULL OR longitude IS NULL) THEN
                RAISE EXCEPTION 'Rollback blocked: incident location or provenance would be lost';
            END IF;
        END $guard$;

ALTER TABLE public.incidents ALTER COLUMN latitude SET NOT NULL;

ALTER TABLE public.incidents ALTER COLUMN longitude SET NOT NULL;

ALTER TABLE public.incidents DROP CONSTRAINT ck_incidents_location_consistency;

ALTER TABLE public.incidents DROP CONSTRAINT ck_incidents_coordinate_pair;

ALTER TABLE public.incidents DROP CONSTRAINT ck_incidents_location_source;

ALTER TABLE public.incidents DROP COLUMN location_recorded_at;

ALTER TABLE public.incidents DROP COLUMN location_source;

UPDATE public.crashlink_alembic_version SET version_num='0001_crashlink' WHERE public.crashlink_alembic_version.version_num = '0002_incident_location';

COMMIT;
