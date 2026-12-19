"""Alembic only. Never fall back to the service connection."""
import os
from pathlib import Path

from dotenv import dotenv_values
from sqlalchemy import create_engine
from sqlalchemy.engine import make_url
from sqlalchemy.pool import NullPool


def migration_engine():
    path = Path(__file__).resolve().parents[1] / ".env.migrations"
    raw = os.getenv("MIGRATION_DATABASE_URL") or dotenv_values(
        path, interpolate=False
    ).get("MIGRATION_DATABASE_URL")
    try:
        url = make_url(raw)
        if (url.username != "postgres.czuknydshuowfwetbjjs" or url.database != "postgres"
                or not url.host.endswith(".pooler.supabase.com") or url.port != 5432
                or set(url.query) - {"sslmode"}):
            raise ValueError
    except Exception:
        raise RuntimeError("Missing or unexpected CrashLink migration target") from None
    if url.query.get("sslmode") not in {"verify-full", "verify-ca"}:
        url = url.update_query_dict({"sslmode": "require"})
    return create_engine(url.set(drivername="postgresql+psycopg"), poolclass=NullPool,
                         hide_parameters=True, connect_args={"connect_timeout": 10})
