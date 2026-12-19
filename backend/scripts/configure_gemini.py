"""Configure only the backend secret, with no command-line key or echo."""

import getpass
import os
import subprocess
import sys
import warnings
from pathlib import Path

from dotenv import set_key


def main():
    path = Path(__file__).resolve().parents[1] / ".env"
    if not sys.stdin.isatty() or path.is_symlink() or not path.is_file():
        sys.exit("Use a private terminal with an existing backend/.env.")
    if subprocess.run(
        ["git", "check-ignore", "-q", ".env"], cwd=path.parent, check=False
    ).returncode:
        sys.exit("Refusing to write an unprotected environment file.")
    with warnings.catch_warnings():
        warnings.simplefilter("error", getpass.GetPassWarning)
        key = getpass.getpass("Gemini API key (hidden): ").strip()
    if not key.isascii() or len(key) < 20 or not key.isprintable() or " " in key:
        sys.exit("Invalid key format.")
    previous = os.umask(0o077)
    try:
        path.chmod(0o600)
        if not set_key(path, "GEMINI_API_KEY", key)[0]:
            sys.exit("Configuration failed.")
        path.chmod(0o600)
    finally:
        os.umask(previous)
    print("Gemini key saved locally. Restart the backend to reload configuration.")


if __name__ == "__main__":
    try:
        main()
    except (OSError, ValueError, EOFError, getpass.GetPassWarning):
        sys.exit("Could not securely update backend/.env.")
