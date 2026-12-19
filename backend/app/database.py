"""Shared synchronous database boundary. Importing this module opens no connection."""

import os
from collections.abc import Iterator
from pathlib import Path

from dotenv import dotenv_values
from sqlalchemy import create_engine, event, text
from sqlalchemy.engine import URL, make_url
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session, sessionmaker

from .base import Base as Base

ENV_FILE = Path(__file__).resolve().parents[1] / ".env"


def _database_url() -> URL:
    try:
        raw = os.getenv("DATABASE_URL") or dotenv_values(ENV_FILE, interpolate=False)["DATABASE_URL"]
        url = make_url(raw)
        if url.drivername in {"postgres", "postgresql", "postgresql+psycopg"} and url.host:
            if url.host not in {"localhost", "127.0.0.1", "::1"}:
                if (url.username or "").split(".")[0] != "crashlink_runtime":
                    raise RuntimeError("Application requires crashlink_runtime")
                if set(url.query) - {"sslmode"}:
                    raise RuntimeError("Unsupported runtime connection parameters")
            url = url.set(drivername="postgresql+psycopg")
            if url.host.endswith(".supabase.com") or url.host.endswith(".supabase.co"):
                if url.query.get("sslmode") not in {"verify-ca", "verify-full"}:
                    url = url.update_query_dict({"sslmode": "require"})
            return url
    except (KeyError, ValueError, SQLAlchemyError):
        pass
    raise RuntimeError("Missing or invalid PostgreSQL DATABASE_URL")


engine = create_engine(
    _database_url(),
    hide_parameters=True,
    pool_pre_ping=True,
    connect_args={"connect_timeout": 10, "options": "-c timezone=UTC"},
)


@event.listens_for(engine, "connect")
def _check_runtime(connection, _record):
    with connection.cursor() as cursor:
        cursor.execute("""
            SELECT current_user = 'crashlink_runtime' AND session_user = current_user
                   AND NOT (rolsuper OR rolbypassrls OR rolcreaterole OR rolcreatedb)
            FROM pg_roles WHERE rolname = current_user
        """)
        if cursor.fetchone() != (True,):
            raise RuntimeError("Unsafe application database identity")
    connection.rollback()


SessionLocal = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)


def get_db() -> Iterator[Session]:
    """Services own commits. Closing rolls back any remaining transaction."""
    with SessionLocal() as session:
        try:
            yield session
        except BaseException:
            session.rollback()
            raise


def check_database_health() -> bool:
    """Return readiness without exposing driver diagnostics."""
    try:
        with engine.connect() as connection:
            return connection.scalar(text("SELECT 1")) == 1
    except SQLAlchemyError:
        return False
