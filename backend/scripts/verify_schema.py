"""Read-only catalog checks for the Phase 6B schema. Run via python -m scripts.verify_schema."""
import sys
from collections import Counter

from alembic.migration import MigrationContext
from sqlalchemy import inspect, text

from app import models
from app.base import Base
from migrations.owner import migration_engine

tables = Base.metadata.tables
ledger = 'crashlink_alembic_version'


def verify(c):
    c.exec_driver_sql("SET TRANSACTION READ ONLY")
    ctx = MigrationContext.configure(c, opts=dict(version_table=ledger, version_table_schema='public'))
    assert ctx.get_current_heads() == ('0002_incident_location',)
    print('Revision 0002_incident_location verified')
    names = list(tables) + [ledger]

    def query(sql):
        return c.execute(text(sql), {'names': names}).all()

    assert len(query("""select relname from pg_class where relnamespace='public'::regnamespace
                     and relkind='r' and relname=any(:names) and relrowsecurity""")) == 17
    assert len(query("""select tablename from pg_policies where schemaname='public'
        and tablename=any(:names) and policyname='deny_browser' and permissive='RESTRICTIVE'
        and qual='false' and with_check='false' and roles @> array['anon','authenticated']::name[]""")) == 16
    acl = query("""select relname,rolname,p from pg_class cross join pg_roles
        cross join unnest(array['SELECT','INSERT','UPDATE','DELETE','TRUNCATE','REFERENCES','TRIGGER']) p
        where relnamespace='public'::regnamespace and relname=any(:names)
        and rolname in ('anon','authenticated','crashlink_runtime')
        and has_table_privilege(rolname,pg_class.oid,p)""")
    expected = set()
    for name in tables:
        perms = ['SELECT','INSERT']
        if name not in {'audit_logs','incident_events','incident_locations','ai_assessments'}:
            perms.append('UPDATE')
        if name == 'emergency_contacts':
            perms.append('DELETE')
        expected.update((name,'crashlink_runtime',p) for p in perms)
    assert set(acl) == expected
    assert not query("""select relname from pg_class cross join pg_roles where relnamespace='public'::regnamespace
        and relname=any(:names) and rolname in ('anon','authenticated')
        and has_any_column_privilege(rolname,pg_class.oid,'SELECT, INSERT, UPDATE, REFERENCES')""")
    print('All 17 RLS flags, 16 browser policies, browser and runtime ACLs verified')
    inspector = inspect(c)
    cols = inspector.get_multi_columns(schema='public',filter_names=list(tables))
    for name,t in tables.items():
        actual = cols['public', name]
        assert [(col['name'],col['type'].compile(dialect=c.dialect),col['nullable']) for col in actual] == [
            (col.name,col.type.compile(dialect=c.dialect),col.nullable) for col in t.c], name
    print('169 columns match names, types and nullability')
    rows = query("""select relname,conname,contype,pg_get_constraintdef(k.oid) from pg_constraint k
        join pg_class on conrelid=pg_class.oid where relnamespace='public'::regnamespace
        and relname=any(:names) and contype in ('p','u','f','c') and convalidated""")
    actual = {(t,n):definition for t,n,kind,definition in rows if t != ledger}
    assert set(actual)=={(t.name,k.name) for t in tables.values() for k in t.constraints}
    for t in tables.values():
        for fk in t.foreign_keys:
            target=fk.target_fullname[:-3]
            assert f'FOREIGN KEY ({fk.parent.name}) REFERENCES {target}(id)' in actual[t.name,fk.constraint.name]
        assert actual[t.name,t.primary_key.name]=='PRIMARY KEY (id)'
    assert 'ON DELETE RESTRICT' in actual['users','fk_users_id_users']
    print('Validated constraints',Counter(k for t,n,k,d in rows if t!=ledger))
    indexes = query("""select t.relname,i.relname,pg_get_indexdef(i.oid) from pg_index x
        join pg_class t on t.oid=x.indrelid join pg_class i on i.oid=x.indexrelid
        where t.relnamespace='public'::regnamespace and t.relname=any(:names)
        and x.indisready and x.indisvalid""")
    definitions = {(t,i):d for t,i,d in indexes if t!=ledger}
    assert len(definitions)==55
    for t in tables.values():
        for idx in t.indexes:
            sql=definitions[t.name,idx.name]
            assert '('+', '.join(idx.columns.keys())+')' in sql
            if idx.unique:
                assert 'UNIQUE INDEX' in sql and ' WHERE ' in sql
                assert all(x in sql for x in ('DECLINED','CANCELLED','COMPLETED'))
    print('30 explicit and 25 constraint indexes verified')


if __name__ == '__main__':
    if not __debug__:
        sys.exit('Assertions required')
    try:
        with migration_engine().connect() as connection:
            verify(connection)
    except Exception as exc:
        import traceback
        sys.exit((type(exc).__name__,traceback.extract_tb(exc.__traceback__)[-1].lineno,
                  getattr(getattr(exc,'orig',exc),'sqlstate',None)))
