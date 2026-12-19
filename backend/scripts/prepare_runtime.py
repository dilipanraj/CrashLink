"""Run interactively from backend/. Stage only a local restricted connection URL."""
from getpass import getpass
from pathlib import Path
import os
import re
import sys
from urllib.parse import quote

from dotenv import dotenv_values
from sqlalchemy.engine import make_url

ROOT = Path(__file__).resolve().parents[1]
REF = "czuknydshuowfwetbjjs"


def main():
    if not sys.stdin.isatty():
        sys.exit("Run from an interactive local terminal.")
    config = dotenv_values(ROOT / ".env", interpolate=False)
    admin = make_url(config["DATABASE_URL"])
    if not (
        config["SUPABASE_URL"].rstrip("/") == f"https://{REF}.supabase.co"
        and admin.username == f"postgres.{REF}"
        and re.fullmatch(r"[a-z0-9.-]+\.pooler\.supabase\.com", admin.host)
        and admin.port == 5432 and admin.database == "postgres"
    ):
        sys.exit("Unexpected project or session pooler.")
    password = getpass("New unique crashlink_runtime password (hidden, 24+ characters): ")
    if len(password) < 24 or not password.isascii() or not password.isprintable() or password == admin.password:
        sys.exit("Use a distinct printable ASCII password of at least 24 characters.")
    if password != getpass("Confirm new password (hidden): "):
        sys.exit("Passwords differ.")
    uri = (f"postgresql+psycopg://crashlink_runtime.{REF}:{quote(password, safe='')}"
           f"@{admin.host}:5432/postgres?sslmode=require")
    if make_url(uri).password != password:
        sys.exit("URL encoding failed.")
    fd = os.open(ROOT / ".env.runtime", os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
    with os.fdopen(fd, "w") as stream:
        stream.write(f"DATABASE_URL={uri}\n")
    print("Runtime configuration staged locally. Database unchanged.")


if __name__ == "__main__":
    try:
        main()
    except FileExistsError:
        sys.exit("Runtime file already exists. Nothing overwritten.")
    except Exception:
        sys.exit("Local configuration error. No credentials displayed.")
