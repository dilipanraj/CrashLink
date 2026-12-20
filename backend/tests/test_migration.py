"""Offline checks for the initial migration. No live database or rollback required."""

import re
import unittest
from io import StringIO
from pathlib import Path
from unittest.mock import patch

from alembic import command
from alembic.config import Config
from alembic.script import ScriptDirectory
from sqlalchemy.dialects import postgresql
from sqlalchemy.schema import CreateIndex, CreateTable

from app import models  # noqa: F401
from app.database import Base, engine


def definition(sql):
    # Constraint ordering is immaterial. Preserve all expressions and types.
    return sorted(line.strip().rstrip(",") for line in sql.splitlines()[1:-1])


class MigrationTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        output = StringIO()
        config = Config(str(Path(__file__).resolve().parents[1] / "alembic.ini"),
                        output_buffer=output)
        scripts = ScriptDirectory.from_config(config)
        cls.revision = scripts.get_revision("0001_crashlink")
        with patch.object(engine, "connect", side_effect=AssertionError("unexpected connection")):
            command.upgrade(config, cls.revision.revision, sql=True)
        cls.sql = output.getvalue()

    def test_schema(self):
        self.assertIsNone(self.revision.down_revision)
        tables = Base.metadata.tables
        self.assertEqual(sum(len(t.c) for t in tables.values()), 169)
        self.assertEqual(sum(len(t.foreign_keys) for t in tables.values()), 23)
        creates = re.findall(r"CREATE TABLE (\w+) \(.*?\n\)", self.sql, re.S)
        self.assertEqual(tuple(creates), self.revision.module.TABLES)
        self.assertEqual(set(creates), set(tables))
        dialect = postgresql.dialect()
        for name, table in tables.items():
            with self.subTest(table=name):
                expected = str(CreateTable(table).compile(dialect=dialect)).strip()
                actual = re.search(rf"CREATE TABLE {name} \(.*?\n\)", self.sql, re.S)[0]
                original = definition(expected)
                if name == "incidents":
                    # Reconstruct the original contract, not the expanded head.
                    added = ("location_source ", "location_recorded_at ",
                             "CONSTRAINT ck_incidents_location_",
                             "CONSTRAINT ck_incidents_coordinate_pair ")
                    original = sorted(
                        line + (" NOT NULL" if line in {"latitude DOUBLE PRECISION",
                                                       "longitude DOUBLE PRECISION"} else "")
                        for line in original if not line.startswith(added)
                    )
                self.assertEqual(original, definition(actual))
                for fk in table.foreign_keys:
                    if fk.column.table.schema == "auth":
                        self.assertEqual(fk.target_fullname, "auth.users.id")
                        continue
                    self.assertLess(creates.index(fk.column.table.name), creates.index(name))
        expected_indexes = {str(CreateIndex(i).compile(dialect=dialect))
                            for t in tables.values() for i in t.indexes}
        self.assertEqual(len(expected_indexes), 30)
        self.assertEqual(set(re.findall(r"CREATE (?:UNIQUE )?INDEX [^;]+", self.sql)),
                         expected_indexes)

    def test_scope_and_access(self):
        self.assertEqual(self.sql.count("REFERENCES auth.users (id) ON DELETE RESTRICT"), 1)
        self.assertNotRegex(self.sql.replace("REFERENCES auth.users (id)", ""), r"(?i)\bDROP\b|\b(?:auth|storage|pg_catalog)\.")
        self.assertIn("SET LOCAL search_path = public", self.sql)
        self.assertEqual(self.sql.count("CREATE TABLE "), 17)
        for name in (*self.revision.module.TABLES, "crashlink_alembic_version"):
            self.assertIn(f"ALTER TABLE public.{name} ENABLE ROW LEVEL SECURITY", self.sql)
            self.assertIn(f"REVOKE ALL ON TABLE public.{name} FROM PUBLIC, anon, authenticated, service_role", self.sql)
            if name != "crashlink_alembic_version":
                self.assertIn(f"CREATE POLICY deny_browser ON public.{name} AS RESTRICTIVE "
                              "FOR ALL TO anon, authenticated USING (false) WITH CHECK (false)", self.sql)
        grants = re.findall(r"GRANT (.*?) ON TABLE public\.(\w+) TO (\w+);", self.sql)
        self.assertEqual(len(grants), 16)
        self.assertEqual({role for _, _, role in grants}, {"crashlink_runtime"})
        self.assertEqual([g for g, t, _ in grants if t == "audit_logs"], ["SELECT, INSERT"])
        self.assertNotIn("backend_access ON public.audit_logs", self.sql)
