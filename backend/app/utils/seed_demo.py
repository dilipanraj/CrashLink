"""Dry run by default. See docs/DEMO_SEED.md before using --apply."""
import argparse
import getpass
import json
import os
from pathlib import Path
import secrets
import sys
from uuid import UUID
from http.client import HTTPSConnection

from dotenv import dotenv_values
from sqlalchemy import select, text
from sqlalchemy.dialects.postgresql import insert

from app import models  # Register the application tables.
from app.base import Base
from app.utils.demo_data import ACCOUNTS, VERSION, build, stable

ROOT = Path(__file__).resolve().parents[2]
PROJECT = "czuknydshuowfwetbjjs"
HOST = PROJECT + ".supabase.co"
VAULT = ROOT / ".env.seed-passwords"


class SeedError(Exception):
    """Messages here must be safe for display."""


def guard(url, cfg):
    if not (cfg.get("APP_ENV") == "development" and cfg.get("DEMO_MODE") == "true"
            and cfg.get("MOCK_SMS_ENABLED") == "true"
            and cfg.get("SUPABASE_URL", "").rstrip("/") == "https://" + HOST
            and url.username == "crashlink_runtime." + PROJECT
            and url.database == "postgres" and url.port == 5432
            and url.host and url.host.endswith(".pooler.supabase.com")
            and url.query.get("sslmode") in {"require", "verify-ca", "verify-full"}):
        raise SeedError("Unexpected project, database, login or demo settings.")


def admin_request(key, path, payload=None):
    # Fixed host, certificate validation, no redirects, no credentials in URLs.
    conn = HTTPSConnection(HOST, timeout=20)
    try:
        conn.request("POST" if payload else "GET", "/auth/v1/admin/users" + path,
                     body=json.dumps(payload) if payload else None,
                     headers={"apikey": key, "Content-Type": "application/json"})
        response = conn.getresponse()
        if response.status not in (200, 201):
            raise SeedError(f"Auth admin request failed (HTTP {response.status}).")
        return json.loads(response.read())
    finally:
        conn.close()


def provision(request, vault):
    existing = {}
    page = 1
    while True:
        users = request(f"?page={page}&per_page=100")["users"]
        for user in users:
            email = (user.get("email") or "").lower()
            if email in ACCOUNTS:
                if user.get("app_metadata", {}).get("crashlink_seed") != VERSION or email in existing:
                    raise SeedError("Auth email collision. No existing identity will be repurposed.")
                existing[email] = UUID(user["id"])
        if len(users) < 100:
            break
        page += 1
    missing = set(ACCOUNTS) - existing.keys()
    if missing:
        if vault.is_symlink():
            raise SeedError("Unsafe local credential file.")
        if not vault.exists():
            if existing:
                raise SeedError("Partial Auth setup. Recover the original local credential file.")
            fd = os.open(vault, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
            with os.fdopen(fd, "w") as f:
                json.dump({e: secrets.token_urlsafe(28) + "aB7!" for e in ACCOUNTS}, f)
        if vault.stat().st_mode & 0o077:
            raise SeedError("Local account credentials must be owner-only.")
        passwords = json.loads(vault.read_text())
        if set(passwords) != set(ACCOUNTS):
            raise SeedError("Unexpected local account list.")
        for email in sorted(missing):
            created = request("", {"email": email, "password": passwords[email],
                                   "email_confirm": True,
                                   "app_metadata": {"crashlink_seed": VERSION}})
            if created["email"].lower() != email:
                raise SeedError("Auth response email mismatch.")
            existing[email] = UUID(created["id"])
    return existing


def plan(connection, data, preview=False):
    """Check stable keys without overwriting runtime changes."""
    pending = {}
    for name, rows in data.items():
        t = Base.metadata.tables[name]
        ids = {row["id"] for row in rows}
        if len(ids) != len(rows):
            raise SeedError("Duplicate fixture ID.")
        if name == "users":
            matches = connection.execute(select(t.c.id, t.c.email, t.c.role).where(
                t.c.email.in_(ACCOUNTS) | t.c.id.in_(ids))).all()
            for uid, email, role in matches:
                if ACCOUNTS.get(email) != role or (not preview and uid not in ids):
                    raise SeedError("Existing application profile conflict.")
            by_email = {email: uid for uid, email, _ in matches}
            if not preview and any(by_email.get(r["email"], r["id"]) != r["id"] for r in rows):
                raise SeedError("Application identity mismatch.")
            pending[name] = [r for r in rows if r["email"] not in by_email]
            continue
        condition = t.c.id.in_(ids)
        keys = {"incidents": ("incident_code", "idempotency_key", "is_synthetic", "demo_mode"),
                "ambulances": ("vehicle_number", "demo_mode"),
                "hospitals": ("demo_mode",),
                "hospital_availability": ("hospital_id",),
                "incident_events": ("incident_id", "event_type"),
                "ambulance_dispatches": ("incident_id", "ambulance_id")}.get(name, ())
        for key in {"incidents": ("incident_code", "idempotency_key"),
                    "ambulances": ("vehicle_number",),
                    "hospital_availability": ("hospital_id",)}.get(name, ()):
            condition |= t.c[key].in_([r[key] for r in rows])
        profiles = {"responders": "user_id", "ambulances": "driver_user_id",
                    "emergency_contacts": "user_id", "hospitals": "staff_user_id"}
        if not preview and name in profiles:
            keys += (profiles[name],)
            if name in ("responders", "ambulances"):
                condition |= t.c[profiles[name]].in_([r[profiles[name]] for r in rows])
        found = connection.execute(select(t.c.id, *(t.c[k] for k in keys)).where(condition))
        wanted = {r["id"]: r for r in rows}
        for match in found.mappings():
            row = wanted.pop(match["id"], None)
            if row is None or any(row[k] != match[k] for k in keys):
                raise SeedError(f"Conflicting seed key in {name}.")
        pending[name] = list(wanted.values())
    return pending


def write_missing(connection, data):
    pending = plan(connection, data)
    for name, rows in pending.items():
        if rows:
            connection.execute(insert(Base.metadata.tables[name]), rows)
    if any(plan(connection, data).values()):
        raise SeedError("Incomplete seed. Rolling back.")
    return sum(map(len, pending.values()))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--dry-run", action="store_true")
    mode.add_argument("--apply", action="store_true")
    args = parser.parse_args()
    from app.database import engine
    guard(engine.url, {**dotenv_values(ROOT / ".env", interpolate=False), **os.environ})
    preview = build({email: stable(email) for email in ACCOUNTS})
    with engine.connect() as c:
        c.exec_driver_sql("SET TRANSACTION READ ONLY")
        if not c.scalar(text("SELECT current_user='crashlink_runtime' AND current_schema()='public' "
                             "AND current_database()='postgres' AND current_setting('transaction_read_only')='on'")):
            raise SeedError("Unexpected database session.")
        pending = plan(c, preview, preview=True)
        c.rollback()
    for name, rows in preview.items():
        print(f"{name}: {len(rows)} planned, {len(pending[name])} missing")
    print("Application rows missing:", sum(map(len, pending.values())))
    if not args.apply:
        print("Read-only preview. Auth placeholders only; no Auth requests or data writes.")
        return
    if not sys.stdin.isatty():
        raise SeedError("Use a private interactive terminal.")
    key = getpass.getpass("Supabase project secret key (hidden): ")
    if not key.startswith("sb_secret_"):
        raise SeedError("Expected a server-side Supabase secret key.")
    with engine.begin() as c:
        if not c.scalar(text("SELECT pg_try_advisory_xact_lock(20261220, 3)")):
            raise SeedError("Seed already running.")
        identities = provision(lambda *args: admin_request(key, *args), VAULT)
        count = write_missing(c, build(identities))
    print(f"Seed committed. {count} application rows added.")


if __name__ == "__main__":
    try:
        main()
    except SeedError as exc:
        sys.exit(str(exc))
    except Exception as exc:
        sys.exit(f"Seed stopped ({type(exc).__name__}). Check configuration and Auth progress before retrying.")
