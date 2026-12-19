"""Offline contract tests. No SQL is executed against a database."""

import re
import unittest
from pathlib import Path
from unittest.mock import patch

from sqlalchemy import inspect
from sqlalchemy.dialects import postgresql
from sqlalchemy.exc import OperationalError
from sqlalchemy.orm import configure_mappers
from sqlalchemy.schema import CreateIndex, CreateTable

from app import database, models

ROOT = Path(__file__).resolve().parents[2]
PG = postgresql.dialect()
TABLES = database.Base.metadata.tables


class ModelTests(unittest.TestCase):
    def test_dictionary(self):
        configure_mappers()
        spec = (ROOT / "database/DATA_DICTIONARY.md").read_text()
        sections = dict(re.findall(r"## \d+ · (\w+)\n(.*?)(?=\n## )", spec, re.S))
        self.assertEqual(len(TABLES), 16)
        self.assertEqual(set(TABLES), set(sections))
        self.assertEqual({getattr(models, n).__tablename__ for n in models.__all__}, set(TABLES))
        for name, section in sections.items():
            table = TABLES[name]
            fields = dict(re.findall(r"\| `(\w+)` \| ([^|]+) \|", section))
            self.assertEqual(table.c.keys(), list(fields))
            for key, definition in fields.items():
                column = table.c[key]
                with self.subTest(table=name, column=key):
                    actual = column.type.compile(dialect=PG).replace(", ", ",")
                    actual = actual.replace("TIMESTAMP WITH TIME ZONE", "TIMESTAMPTZ")
                    self.assertTrue(definition.startswith(actual), actual)
                    self.assertEqual(column.nullable, "nullable" in definition)
                    self.assertEqual(column.primary_key, "PK" in definition)
                    self.assertEqual(bool(column.unique), "UNIQUE" in definition)
                    if "FK " in definition:
                        self.assertTrue(column.index or column.unique or column.primary_key)
                        self.assertEqual(next(iter(column.foreign_keys)).target_fullname,
                                         definition.split("FK ")[1] + ".id")
        self.assertIsNone(TABLES["users"].c.id.default)
        self.assertEqual(models.IncidentEvent.event_metadata.name, "metadata")
        self.assertEqual(models.AuditLog.audit_metadata.name, "metadata")

    def test_relationships(self):
        diagram = (ROOT / "database/ER_DIAGRAM.md").read_text()
        edges = re.findall(r'    (\w+) (\S+) (\w+) : "(\w+)"', diagram)
        self.assertEqual(len(edges), 23)
        self.assertEqual(sum(len(t.foreign_keys) for t in TABLES.values()), 23)
        mappings = {inspect(getattr(models, n)).local_table.name:
                    inspect(getattr(models, n)) for n in models.__all__}
        for parent, cardinality, child, key in edges:
            column = TABLES[child].c[key]
            if parent == "auth_users":
                fk, = column.foreign_keys
                self.assertEqual((child, key, fk.target_fullname, fk.ondelete),
                                 ("users", "id", "auth.users.id", "RESTRICT"))
                continue
            rel, = [r for r in mappings[child].relationships if r.local_columns == {column}]
            self.assertFalse(rel.uselist)
            self.assertEqual(rel.mapper, mappings[parent])
            reverse = rel.mapper.relationships[rel.back_populates]
            self.assertEqual(reverse.uselist, cardinality.endswith("{"))
            self.assertEqual(column.nullable, cardinality.startswith("|o"))
            self.assertNotIn("delete", reverse.cascade)

    def test_postgres_ddl(self):
        partial = set()
        for table in database.Base.metadata.sorted_tables:
            self.assertIn("CREATE TABLE", str(CreateTable(table).compile(dialect=PG)))
            for index in table.indexes:
                sql = str(CreateIndex(index).compile(dialect=PG))
                if index.unique and " WHERE " in sql:
                    self.assertEqual(table.name, "ambulance_dispatches")
                    self.assertIn("status NOT IN ('DECLINED', 'CANCELLED', 'COMPLETED')", sql)
                    partial.add(tuple(index.columns.keys()))
        self.assertEqual(partial, {("incident_id",), ("ambulance_id",)})

    def test_cleanup(self):
        with patch.object(database, "SessionLocal") as factory:
            session = factory.return_value.__enter__.return_value
            dependency = database.get_db()
            self.assertIs(next(dependency), session)
            with self.assertRaises(ValueError):
                dependency.throw(ValueError())
            session.rollback.assert_called_once()
            session.commit.assert_not_called()
            factory.return_value.__exit__.assert_called_once()

    def test_health_failure(self):
        with patch.object(database.engine, "connect", side_effect=OperationalError(None, None, None)):
            self.assertFalse(database.check_database_health())
