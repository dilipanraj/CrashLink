"""Exercise both real Alembic revisions with the deterministic demo dataset."""

from datetime import UTC, datetime
from pathlib import Path
from unittest.mock import patch
from uuid import uuid4

import pytest
from alembic import command
from alembic.config import Config
from sqlalchemy import MetaData, Table, create_engine, inspect, text
from sqlalchemy.exc import DBAPIError, IntegrityError
from sqlalchemy.orm import Session

from app.base import Base
from app.services.ambulance_service import AmbulanceService, DispatchError
from app.services.analytics_service import Analytics, Filters
from app.utils.demo_data import ACCOUNTS, build, stable
from scripts.verify_schema import verify
from test_ambulances import engine  # noqa: F401 - guarded socket fixture

OLD = "0001_crashlink"
NEW = "0002_incident_location"
IDENTITIES = {email: stable(email) for email in ACCOUNTS}
ADMIN = next(IDENTITIES[email] for email in ACCOUNTS if ACCOUNTS[email] == "ADMIN")
VICTIM = next(IDENTITIES[email] for email in ACCOUNTS if ACCOUNTS[email] == "VICTIM")
STAMP = datetime(2026, 12, 20, tzinfo=UTC)
PINS = {
    "UNAVAILABLE": (None, None, None, None),
    "GPS": (13.05, 80.24, 18, STAMP),
    "MANUAL": (13.05, 80.24, None, STAMP),
}


def migrate(db, revision, operation=command.upgrade):
    config = Config(str(Path(__file__).resolve().parents[1] / "alembic.ini"))
    # Inject only the private fixture engine. The production target guard stays intact.
    with patch("migrations.owner.migration_engine", return_value=db):
        operation(config, revision)


@pytest.fixture
def seeded(engine):  # noqa: F811 - pytest fixture injection
    name = f"phase6b_{uuid4().hex}"
    with engine.connect().execution_options(isolation_level="AUTOCOMMIT") as conn:
        for role in ("anon", "authenticated", "service_role", "crashlink_runtime"):
            conn.exec_driver_sql(f"""
                DO $$ BEGIN
                    IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = '{role}') THEN
                        CREATE ROLE {role} NOLOGIN;
                    END IF;
                END $$;
            """)
        conn.exec_driver_sql(f"CREATE DATABASE {name}")
    db = create_engine(engine.url.set(database=name))
    try:
        with db.begin() as conn:
            conn.exec_driver_sql("CREATE SCHEMA auth")
            conn.exec_driver_sql("CREATE TABLE auth.users (id uuid PRIMARY KEY)")
            conn.execute(text("INSERT INTO auth.users VALUES (:id)"),
                         [{"id": uid} for uid in IDENTITIES.values()])
        migrate(db, OLD)
        with db.begin() as conn:
            fixture = build(IDENTITIES)
            for model in Base.metadata.sorted_tables:
                if model.name not in fixture:
                    continue
                rows = fixture[model.name]
                if model.name == "incidents":
                    rows = [{k: v for k, v in row.items() if k != "location_source"}
                            for row in rows]
                original = Table(model.name, MetaData(), schema="public",
                                 autoload_with=conn, resolve_fks=False)
                conn.execute(original.insert(), rows)
        yield db
    finally:
        db.dispose()


def history(conn):
    return {
        name: conn.scalars(text(f"""
            SELECT to_jsonb(t) - 'location_source' - 'location_recorded_at'
            FROM public.{name} AS t ORDER BY id
        """)).all()
        for name in sorted(Base.metadata.tables)
    }


def protection(conn):
    return tuple(conn.execute(text(query)).all() for query in (
        """SELECT c.relname, c.relacl::text, c.relrowsecurity, c.relforcerowsecurity
           FROM pg_class c WHERE c.relnamespace = 'public'::regnamespace
           AND c.relkind = 'r' ORDER BY c.relname""",
        "SELECT * FROM pg_policies WHERE schemaname = 'public' ORDER BY tablename, policyname",
        "SELECT indexname, indexdef FROM pg_indexes WHERE schemaname = 'public' ORDER BY indexname",
    ))


def analytics(db, dataset="SYNTHETIC_DEMO"):
    with Session(db) as session:
        service = Analytics(session, Filters(dataset=dataset, limit=100))
        return {
            "summary": service.summary(),
            "hotspots": service.hotspots(),
            "hourly": service.series("hourly"),
            "daily": service.series("daily"),
            "locations": service.series("locations"),
            "response-times": service.response_times(),
        }


def insert_incident(conn, source, *, pin=None):
    incident = uuid4()
    lat, lon, accuracy, stamp = PINS[source] if pin is None else pin
    conn.execute(text("""
        INSERT INTO public.incidents
            (id, incident_code, idempotency_key, reported_by, incident_type, source,
             severity_reasons, status, latitude, longitude, gps_accuracy,
             location_source, location_recorded_at)
        VALUES (:id, :code, :key, :reporter, 'ROAD_ACCIDENT', 'MANUAL_SOS',
                '[]', 'ACTIVE', :lat, :lon, :accuracy, :source, :stamp)
    """), dict(id=incident, code=incident.hex[:20], key=incident.hex, reporter=VICTIM,
               lat=lat, lon=lon, accuracy=accuracy, source=source, stamp=stamp))
    return incident


def test_populated_upgrade_and_legacy_rollback(seeded):
    with seeded.connect() as conn:
        baseline = history(conn)
        protections = protection(conn)
    assert sum(map(len, baseline.values())) == 1385
    assert len(baseline["incidents"]) == len(baseline["ambulance_dispatches"]) == 150
    assert len(baseline["incident_events"]) == 1050
    assert all(row["status"] == "RESOLVED" for row in baseline["incidents"])
    assert all(row["status"] == "COMPLETED" for row in baseline["ambulance_dispatches"])
    reports = analytics(seeded)
    assert reports["summary"]["total"] == reports["response-times"]["dispatches"] == 150

    migrate(seeded, NEW)
    with seeded.connect() as conn:
        verify(conn)
        assert history(conn) == baseline
        assert protection(conn) == protections
        assert conn.execute(text("""
            SELECT location_source, location_recorded_at, count(*)
            FROM public.incidents GROUP BY 1, 2
        """)).all() == [("LEGACY", None, 150)]
    assert analytics(seeded) == reports

    migrate(seeded, OLD, command.downgrade)
    with seeded.connect() as conn:
        assert conn.scalar(text("SELECT version_num FROM public.crashlink_alembic_version")) == OLD
        assert history(conn) == baseline
        assert protection(conn) == protections
        columns = {item["name"]: item for item in inspect(conn).get_columns("incidents")}
        assert {"location_source", "location_recorded_at"}.isdisjoint(columns)
        assert not columns["latitude"]["nullable"] and not columns["longitude"]["nullable"]
    assert analytics(seeded) == reports


@pytest.mark.parametrize("source", PINS)
def test_new_source_blocks_rollback(seeded, source):
    migrate(seeded, NEW)
    with seeded.begin() as conn:
        incident = insert_incident(conn, source)
    with pytest.raises(DBAPIError, match="Rollback blocked"):
        migrate(seeded, OLD, command.downgrade)
    with seeded.connect() as conn:
        assert conn.scalar(text("SELECT version_num FROM public.crashlink_alembic_version")) == NEW
        assert conn.execute(text("""
            SELECT location_source, latitude, longitude, gps_accuracy, location_recorded_at
            FROM public.incidents WHERE id = :id
        """), {"id": incident}).one() == (source, *PINS[source])
        assert conn.scalar(text("SELECT count(*) FROM public.ambulance_dispatches")) == 150


def test_location_constraints_and_dispatch_after_upgrade(seeded):
    migrate(seeded, NEW)
    with seeded.begin() as conn:
        no_pin = insert_incident(conn, "UNAVAILABLE")
        gps = insert_incident(conn, "GPS")
        manual = insert_incident(conn, "MANUAL")
        for source, pin in (
            ("UNAVAILABLE", (13, None, None, None)),
            ("UNAVAILABLE", (13, 80, None, None)),
            ("UNAVAILABLE", (None, None, 12, None)),
            ("GPS", (13, 80, 12, None)),
            ("GPS", (91, 80, 12, STAMP)),
            ("GPS", (13, 80, float("inf"), STAMP)),
            ("MANUAL", (13, 80, 12, STAMP)),
            ("LEGACY", (13, 80, None, STAMP)),
            ("INVALID", (None, None, None, None)),
        ):
            with pytest.raises(IntegrityError) as error, conn.begin_nested():
                insert_incident(conn, source, pin=pin)
            assert error.value.orig.sqlstate == "23514"
        conn.execute(text("""
            UPDATE public.ambulances SET status = 'AVAILABLE', latitude = 13.05,
                longitude = 80.24, location_updated_at = :stamp
        """), {"stamp": STAMP})
        unit = conn.scalar(text("SELECT id FROM public.ambulances ORDER BY id LIMIT 1"))

    reports = analytics(seeded, "LIVE_DEMO")
    assert reports["summary"]["total"] == 3
    assert sum(p["count"] for p in reports["hotspots"]["points"]) == 2
    with Session(seeded) as session, session.begin():
        dispatch = AmbulanceService(session, ADMIN, clock=lambda: STAMP)
        for attempt in (lambda: dispatch.nearby(no_pin),
                        lambda: dispatch.reserve(no_pin),
                        lambda: dispatch.reserve(no_pin, unit)):
            with pytest.raises(DispatchError) as error:
                attempt()
            assert (error.value.status, error.value.code) == (409, "LOCATION_REQUIRED")
        assert session.scalar(text("SELECT count(*) FROM ambulance_dispatches")) == 150
        assert dispatch.reserve(gps, unit).incident_id == gps
        assert dispatch.reserve(manual).incident_id == manual
