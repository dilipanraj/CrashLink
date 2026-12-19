"""Initial demo only. Use the restricted login and always abort the outer transaction."""
import sys
import traceback
from uuid import uuid4

from sqlalchemy import text
from sqlalchemy.exc import DBAPIError

from app import models
from app.database import Base, engine


def empty(c):
    sql = " UNION ALL ".join(f"SELECT 1 FROM public.{t}" for t in Base.metadata.tables)
    return c.exec_driver_sql(f"SELECT NOT EXISTS ({sql})").scalar_one()


def verify(c):
    assert c.exec_driver_sql("SELECT current_user='crashlink_runtime'").scalar_one()
    assert empty(c)
    print('Runtime login verified, application tables initially empty')

    def reject(state, constraint, statement, **params):
        try:
            with c.begin_nested():
                c.execute(text(statement), params)
        except DBAPIError as exc:
            assert exc.orig.sqlstate == state
            if constraint:
                assert exc.orig.diag.constraint_name == constraint
            print('Rejected',constraint or statement.split()[0],state,flush=True)
        else:
            raise AssertionError('Unexpected success')

    c.exec_driver_sql("SET LOCAL lock_timeout='3s'")
    c.exec_driver_sql("INSERT INTO audit_logs(id,action,entity_type,metadata) VALUES(gen_random_uuid(),'TEST','test','{}')")
    assert c.exec_driver_sql('SELECT count(*) FROM audit_logs').scalar_one() == 1
    for sql in ["UPDATE audit_logs SET action='TEST'", "DELETE FROM audit_logs", "TRUNCATE audit_logs"]:
        reject('42501',None,sql)
    user = "INSERT INTO users(id,full_name,email) VALUES(:u,'Test',:email)"
    u,v = uuid4(),uuid4()
    reject('23503','fk_users_id_users',user,u=u,email='test@example.invalid')
    # Delay only the Auth check for fictional profile IDs. Never commit these fixtures.
    c.exec_driver_sql('SET CONSTRAINTS fk_users_id_users DEFERRED')
    for uid in (u,v):
        c.execute(text(user),dict(u=uid,email=f'{uid}@example.invalid'))
    incident = """INSERT INTO incidents(id,incident_code,reported_by,incident_type,source,
        latitude,longitude,severity_reasons,status,idempotency_key)
        VALUES(:i,:code,:u,'ROAD_ACCIDENT','MANUAL_SOS',13,80,'[]','ACTIVE',:key)"""
    x,y = uuid4(),uuid4()
    for i in (x,y):
        c.execute(text(incident),dict(i=i,code=i.hex[:20],u=u,key=i.hex))
    reject('23505','uq_incidents_idempotency_key',incident,i=uuid4(),code='other',u=u,key=x.hex)
    reject('23505','uq_incidents_incident_code',incident,i=uuid4(),code=x.hex[:20],u=u,key='other')
    for col,value in [('latitude',91),('longitude',-181),('severity_score',101),('severity_score',-1)]:
        reject('23514','ck_incidents_'+col,f'UPDATE incidents SET {col}=:v WHERE id=:i',v=value,i=x)
    responder=uuid4()
    c.execute(text("INSERT INTO responders(id,user_id,skills,verification_status) VALUES(:r,:u,'[]','PENDING')"),
              dict(r=responder,u=u))
    invite="""INSERT INTO responder_responses(id,incident_id,responder_id,status)
              VALUES(gen_random_uuid(),:i,:r,'INVITED')"""
    c.execute(text(invite),dict(i=x,r=responder))
    reject('23505','uq_responder_responses_incident_id_responder_id',invite,i=x,r=responder)
    a,b=uuid4(),uuid4()
    for driver,unit in [(u,a),(v,b)]:
        c.execute(text("""INSERT INTO ambulances(id,driver_user_id,vehicle_number,ambulance_type,status)
                          VALUES(:a,:u,:v,'DEMO','AVAILABLE')"""),dict(a=unit,u=driver,v=unit.hex[:20]))
    dispatch="""INSERT INTO ambulance_dispatches(id,incident_id,ambulance_id,status)
                VALUES(gen_random_uuid(),:i,:a,'REQUESTED')"""
    c.execute(text(dispatch),dict(i=x,a=a))
    reject('23505','uq_active_dispatch_incident_id',dispatch,i=x,a=b)
    reject('23505','uq_active_dispatch_ambulance_id',dispatch,i=y,a=a)
    c.execute(text("UPDATE ambulance_dispatches SET status='COMPLETED' WHERE incident_id=:i"),dict(i=x))
    c.execute(text(dispatch),dict(i=x,a=a))
    print('Completed dispatch permits reassignment')


if __name__ == '__main__':
    if not __debug__:
        sys.exit('Assertions required')
    try:
        with engine.connect() as connection:
            try:
                verify(connection)
            finally:
                connection.rollback()
            assert empty(connection)
            print('Rollback verified, all 16 application tables empty')
    except Exception as exc:
        sys.exit((type(exc).__name__,traceback.extract_tb(exc.__traceback__)[-1].lineno,
                  getattr(getattr(exc,'orig',exc),'sqlstate',None)))
