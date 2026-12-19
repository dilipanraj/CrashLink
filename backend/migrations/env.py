"""Only the default public schema and explicitly mapped CrashLink tables are owned."""

from alembic import context

from app import models  # noqa: F401 - register every mapper
from app.base import Base

target_metadata = Base.metadata


def include_name(name, type_, parent_names):
    if type_ == "schema":
        return name is None
    if type_ == "table":
        return name in target_metadata.tables
    return True


def include_object(obj, name, type_, reflected, compare_to):
    # Never propose dropping an object discovered only through reflection.
    if reflected and compare_to is None:
        return False
    table = obj if type_ == "table" else getattr(obj, "table", None)
    return table is None or (table.schema is None and table.name in target_metadata.tables)


options = dict(
    target_metadata=target_metadata,
    include_schemas=False,
    include_name=include_name,
    include_object=include_object,
    compare_type=True,
    version_table="crashlink_alembic_version",
    version_table_schema="public",
)


def run():
    with context.begin_transaction():
        context.execute("SET LOCAL search_path = public")
        context.run_migrations()


if context.is_offline_mode():
    context.configure(dialect_name="postgresql", literal_binds=True, **options)
    run()
else:
    from migrations.owner import migration_engine

    with migration_engine().connect() as connection:
        if connection.dialect.default_schema_name != "public":
            raise RuntimeError("Expected public as the default schema")
        context.configure(connection=connection, **options)
        run()
