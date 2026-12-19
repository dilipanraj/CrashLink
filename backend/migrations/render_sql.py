"""Render the initial revision to stdout without opening a connection."""
from pathlib import Path

from alembic import command
from alembic.config import Config

if __name__ == "__main__":
    config = Config(str(Path(__file__).resolve().parents[1] / "alembic.ini"))
    command.upgrade(config, "0001_crashlink", sql=True)
