"""Demo dispatch. Callers own the transaction and publish only after commit."""

from datetime import UTC, datetime, timedelta
from uuid import uuid4

from sqlalchemy import exists, func, select
from sqlalchemy.orm import Session

from ..models import (
    Alert,
    Ambulance,
    AuditLog,
    Hospital,
    HospitalAvailability,
    HospitalPrealert,
    Incident,
    IncidentEvent,
    User,
)
from ..models import AmbulanceDispatch as Dispatch
from .routing_service import estimate, haversine_km

TERMINAL = ("DECLINED", "CANCELLED", "COMPLETED")
NEXT = {
    "REQUESTED": ("ACCEPTED", "DECLINED"),
    "ACCEPTED": ("EN_ROUTE",),
    "EN_ROUTE": ("ON_SCENE",),
    "ON_SCENE": ("PATIENT_PICKED_UP",),
    "PATIENT_PICKED_UP": ("TRANSPORTING",),
    "TRANSPORTING": ("COMPLETED",),
}
STAMP = {
    "ACCEPTED": "accepted_at",
    "ON_SCENE": "arrived_at",
    "PATIENT_PICKED_UP": "patient_picked_up_at",
    "COMPLETED": "completed_at",
}
ACTIVE = Dispatch.status.not_in(TERMINAL)


class DispatchError(Exception):
    def __init__(self, code, status=409):
        self.code = code
        self.status = status
        super().__init__(code.replace("_", " ").capitalize())


def require(condition, code="FORBIDDEN", status=403):
    if not condition:
        raise DispatchError(code, status)


def confirmed_scene(incident):
    """Capture freshness belongs at ingestion, not at dispatch time."""
    return (
        incident.location_source in {"GPS", "MANUAL"}
        and incident.location_recorded_at is not None
        and incident.latitude is not None and -90 <= incident.latitude <= 90
        and incident.longitude is not None and -180 <= incident.longitude <= 180
    )


def utcnow():
    return datetime.now(UTC)


def locked(stmt):
    return stmt.with_for_update().execution_options(populate_existing=True)


class AmbulanceService:
    def __init__(
        self, db: Session, actor_id, *, stale_seconds=60, speed=30, clock=utcnow
    ):
        self.db = db
        self.actor = actor_id
        self.role = db.scalar(
            select(User.role).where(User.id == actor_id, User.is_active)
        )
        require(self.role)
        self.window = timedelta(seconds=stale_seconds)
        require(self.window > timedelta(0), "INVALID_GPS_WINDOW", 500)
        self.speed = speed
        self.clock = clock
        self.events = []

    def fresh(self, unit):
        return (
            unit.latitude is not None
            and unit.longitude is not None
            and unit.location_updated_at is not None
            and timedelta(0) <= self.clock() - unit.location_updated_at <= self.window
        )

    def audit(self, entity, action, **metadata):
        self.db.add(
            AuditLog(
                actor_user_id=self.actor,
                action=action,
                entity_type=entity.__tablename__,
                entity_id=entity.id,
                audit_metadata={"status": entity.status, **metadata},
                created_at=self.clock(),
            )
        )

    def signal(self, dispatch, event, reservation=None):
        data = {"dispatch_id": str(dispatch.id), "status": dispatch.status}
        now = self.clock()
        if event != "AMBULANCE_LOCATION_UPDATED":
            self.audit(
                dispatch, event, **({"reservation": reservation} if reservation else {})
            )
            self.db.add(
                IncidentEvent(
                    incident_id=dispatch.incident_id,
                    actor_user_id=self.actor,
                    event_type=event,
                    message=f"Demo ambulance {dispatch.status.lower().replace('_', ' ')}",
                    event_metadata=data,
                    created_at=now,
                )
            )
        self.events.append(
            {
                "event": event,
                "incident_id": str(dispatch.incident_id),
                "timestamp": now.isoformat(),
                "data": data,
            }
        )

    def own(self, write=False):
        require(self.role == "AMBULANCE_DRIVER")
        query = select(Ambulance).where(
            Ambulance.driver_user_id == self.actor, Ambulance.demo_mode
        )
        unit = self.db.scalar(locked(query) if write else query)
        require(unit, "AMBULANCE_NOT_FOUND", 404)
        return unit

    def unit_view(self, unit):
        return {
            "id": unit.id,
            "vehicle_number": unit.vehicle_number,
            "ambulance_type": unit.ambulance_type,
            "status": unit.status,
            "online": unit.status != "OFFLINE",
            "demo_mode": True,
            "latitude": unit.latitude,
            "longitude": unit.longitude,
            "location_updated_at": unit.location_updated_at,
            "stale": not self.fresh(unit),
        }

    def availability(self, status):
        unit = self.own(True)
        require(status in ("OFFLINE", "AVAILABLE"), "INVALID_AVAILABILITY", 422)
        require(
            unit.status in ("OFFLINE", "AVAILABLE")
            and not self.db.scalar(
                select(Dispatch.id).where(ACTIVE, Dispatch.ambulance_id == unit.id)
            ),
            "UNIT_ASSIGNED",
            409,
        )
        if unit.status != status:
            unit.status = status
            if status == "OFFLINE":
                unit.latitude = unit.longitude = unit.location_updated_at = None
            self.audit(unit, "AMBULANCE_AVAILABILITY_UPDATED")
        return self.unit_view(unit)

    def location(self, fix):
        unit = self.own(True)
        require(unit.status != "OFFLINE", "UNIT_OFFLINE", 409)
        now = self.clock()
        stamp = fix.location_updated_at or now
        require(now - self.window <= stamp <= now, "INVALID_GPS_TIME", 422)
        if stamp == unit.location_updated_at and (unit.latitude, unit.longitude) == (
            fix.latitude,
            fix.longitude,
        ):
            return self.unit_view(unit)
        require(
            not unit.location_updated_at or stamp > unit.location_updated_at,
            "OLD_LOCATION",
            409,
        )
        unit.latitude, unit.longitude, unit.location_updated_at = (
            fix.latitude,
            fix.longitude,
            stamp,
        )
        self.audit(unit, "AMBULANCE_LOCATION_UPDATED")
        dispatch = self.db.scalar(
            select(Dispatch)
            .join(Incident)
            .where(
                Dispatch.ambulance_id == unit.id,
                ACTIVE,
                Dispatch.status != "REQUESTED",
                Incident.status == "ACTIVE",
                Incident.demo_mode,
            )
        )
        if dispatch:
            self.signal(dispatch, "AMBULANCE_LOCATION_UPDATED")
        return self.unit_view(unit)

    def incident(self, incident_id, write=True):
        stmt = select(Incident).where(Incident.id == incident_id, Incident.demo_mode)
        item = self.db.scalar(locked(stmt) if write else stmt)
        require(item, "INCIDENT_NOT_FOUND", 404)
        return item

    def ranked(self, incident, unit_id=None):
        require(
            incident.status == "ACTIVE" and not incident.is_synthetic,
            "INCIDENT_NOT_ACTIVE",
            409,
        )
        # Called before distance calculations and again under the reservation lock.
        require(confirmed_scene(incident), "LOCATION_REQUIRED", 409)
        stmt = (
            select(Ambulance)
            .join(User, User.id == Ambulance.driver_user_id)
            .where(
                User.is_active,
                User.role == "AMBULANCE_DRIVER",
                Ambulance.demo_mode,
                Ambulance.status == "AVAILABLE",
                ~exists().where(ACTIVE, Dispatch.ambulance_id == Ambulance.id),
            )
        )
        if unit_id:
            stmt = stmt.where(Ambulance.id == unit_id)
        units = self.db.scalars(stmt.execution_options(populate_existing=True))
        return sorted(
            (
                haversine_km(
                    incident.latitude, incident.longitude, u.latitude, u.longitude
                ),
                u.id,
            )
            for u in units
            if self.fresh(u)
        )

    def nearby(self, incident_id, limit=20, offset=0):
        require(self.role == "ADMIN")
        ranking = self.ranked(self.incident(incident_id, False))
        return {
            "items": [
                dict(ambulance_id=uid, **estimate(km, self.speed))
                for km, uid in ranking[offset : offset + limit]
            ],
            "total": len(ranking),
            "limit": limit,
            "offset": offset,
        }

    def reserve(
        self, incident_id, ambulance_id=None, request_id=None, *, automatic=False
    ):
        # automatic is internal only, following an authorized incident activation.
        if not automatic:
            require(self.role == "ADMIN")
        incident = self.incident(incident_id)
        if automatic:
            require(
                self.actor == incident.reported_by
                and not ambulance_id
                and not request_id
            )
        require(
            incident.status == "ACTIVE" and not incident.is_synthetic,
            "INCIDENT_NOT_ACTIVE",
            409,
        )
        token = f"key:{request_id}" if request_id else f"unit:{ambulance_id or 'auto'}"
        key = f"dispatch:{incident_id}:{token}"
        # The incident lock serializes retries. Keep private keys off the public timeline.
        prior = self.db.scalar(
            select(Dispatch)
            .join(AuditLog, AuditLog.entity_id == Dispatch.id)
            .where(
                Dispatch.incident_id == incident_id,
                AuditLog.action.in_(("AMBULANCE_DISPATCHED", "DISPATCH_REUSED")),
                AuditLog.audit_metadata["reservation"].as_string() == key,
            )
        )
        if prior:
            require(
                not ambulance_id or prior.ambulance_id == ambulance_id,
                "DISPATCH_CONFLICT",
                409,
            )
            return prior
        current = self.db.scalar(
            select(Dispatch).where(
                Dispatch.incident_id == incident_id,
                Dispatch.status.not_in(("DECLINED", "CANCELLED")),
            )
        )
        if current:
            require(
                not ambulance_id or current.ambulance_id == ambulance_id,
                "DISPATCH_CONFLICT",
                409,
            )
            self.audit(current, "DISPATCH_REUSED", reservation=key)
            self.db.flush()
            return current
        for _, uid in self.ranked(incident, ambulance_id):
            unit = self.db.scalar(locked(select(Ambulance).where(Ambulance.id == uid)))
            # Recheck under lock after a competing reservation or GPS update.
            eligible = self.ranked(incident, uid)
            if not eligible:
                continue
            dispatch = Dispatch(
                id=uuid4(),
                incident_id=incident.id,
                ambulance_id=uid,
                assigned_at=self.clock(),
                status="REQUESTED",
                **estimate(eligible[0][0], self.speed),
            )
            unit.status = "RESERVED"
            self.db.add(dispatch)
            self.db.add(
                Alert(
                    incident_id=incident.id,
                    recipient_user_id=unit.driver_user_id,
                    channel="IN_APP",
                    alert_type="AMBULANCE_DISPATCHED",
                    message="Demo dispatch requested",
                    status="PENDING",
                    deduplication_key=key,
                )
            )
            self.signal(dispatch, "AMBULANCE_DISPATCHED", key)
            self.db.flush()
            return dispatch
        raise DispatchError("AMBULANCE_UNAVAILABLE")

    def assignment(self, dispatch_id):
        ids = self.db.execute(
            select(Dispatch.incident_id, Dispatch.ambulance_id).where(
                Dispatch.id == dispatch_id
            )
        ).one_or_none()
        require(ids, "DISPATCH_NOT_FOUND", 404)
        incident = self.incident(ids.incident_id)
        unit = self.db.scalar(
            locked(
                select(Ambulance).where(
                    Ambulance.id == ids.ambulance_id, Ambulance.demo_mode
                )
            )
        )
        require(unit, "DISPATCH_NOT_FOUND", 404)
        dispatch = self.db.scalar(
            locked(select(Dispatch).where(Dispatch.id == dispatch_id))
        )
        return incident, unit, dispatch

    def destination(self, dispatch, arrived=False, hospital_id=None):
        stmt = (
            select(Hospital, HospitalAvailability)
            .join(HospitalAvailability)
            .join(HospitalPrealert, HospitalPrealert.hospital_id == Hospital.id)
            .where(
                HospitalPrealert.incident_id == dispatch.incident_id,
                HospitalPrealert.status
                == ("PATIENT_ARRIVED" if arrived else "ACCEPTED"),
                Hospital.is_active,
                Hospital.demo_mode,
            )
        )
        if hospital_id:
            stmt = stmt.where(Hospital.id == hospital_id)
        matches = self.db.execute(locked(stmt)).all()
        require(
            len(matches) == 1,
            "HANDOVER_REQUIRED" if arrived else "ACCEPTED_HOSPITAL_REQUIRED",
            409,
        )
        hospital, availability = matches[0]
        if not arrived:
            require(availability.accepting_patients, "HOSPITAL_UNAVAILABLE", 409)
        return hospital

    def attach_destination(self, dispatch_id, hospital_id):
        """After flushing Fahima's accepted prealert, within the same transaction."""
        incident, _, dispatch = self.assignment(dispatch_id)
        require(
            incident.status == "ACTIVE"
            and dispatch.status in NEXT
            and dispatch.status != "TRANSPORTING",
            "INVALID_TRANSITION",
            409,
        )
        hospital = self.destination(dispatch, hospital_id=hospital_id)
        require(
            self.role == "ADMIN"
            or (self.role == "HOSPITAL_STAFF" and self.actor == hospital.staff_user_id)
        )
        if dispatch.hospital_id != hospital.id:
            require(not dispatch.hospital_id or self.role == "ADMIN")
            dispatch.hospital_id = hospital.id
            self.signal(dispatch, "AMBULANCE_STATUS_UPDATED")
            self.db.flush()
        return dispatch

    def cancel_for_closure(self, incident_id):
        """Call after flushing an authorized incident closure, before committing."""
        incident = self.incident(incident_id)
        require(
            self.role == "ADMIN"
            or self.actor in (incident.reported_by, incident.victim_user_id)
        )
        require(
            incident.status in ("CANCELLED", "RESOLVED"), "INCIDENT_NOT_CLOSED", 409
        )
        did = self.db.scalar(
            select(Dispatch.id).where(Dispatch.incident_id == incident_id, ACTIVE)
        )
        if did:
            _, unit, dispatch = self.assignment(did)
            self.change(unit, dispatch, "CANCELLED")

    def transition(self, dispatch_id, status):
        incident, unit, dispatch = self.assignment(dispatch_id)
        if status == "CANCELLED":
            require(self.role == "ADMIN")
        else:
            require(
                self.role == "AMBULANCE_DRIVER" and self.actor == unit.driver_user_id
            )
        if dispatch.status == status:
            return dispatch
        require(
            incident.status == "ACTIVE" and not incident.is_synthetic,
            "INCIDENT_NOT_ACTIVE",
            409,
        )
        require(
            dispatch.status in NEXT
            and (status == "CANCELLED" or status in NEXT[dispatch.status]),
            "INVALID_TRANSITION",
            409,
        )
        if status == "TRANSPORTING":
            dispatch.hospital_id = self.destination(
                dispatch, hospital_id=dispatch.hospital_id
            ).id
        elif status == "COMPLETED":
            require(dispatch.hospital_id, "HANDOVER_REQUIRED", 409)
            self.destination(dispatch, arrived=True, hospital_id=dispatch.hospital_id)
        self.change(unit, dispatch, status)
        return dispatch

    def change(self, unit, dispatch, status):
        dispatch.status = status
        dispatch.updated_at = self.clock()
        if status in STAMP:
            setattr(dispatch, STAMP[status], dispatch.updated_at)
        unit.status = "AVAILABLE" if status in TERMINAL else "BUSY"
        self.signal(
            dispatch,
            "AMBULANCE_ACCEPTED"
            if status == "ACCEPTED"
            else "AMBULANCE_STATUS_UPDATED",
        )
        self.db.flush()

    def history(self, limit, offset):
        unit = self.own()
        stmt = (
            select(Dispatch)
            .join(Incident)
            .where(Dispatch.ambulance_id == unit.id, Incident.demo_mode)
        )
        total = self.db.scalar(select(func.count()).select_from(stmt.subquery()))
        rows = self.db.scalars(
            stmt.order_by(Dispatch.assigned_at.desc(), Dispatch.id)
            .limit(limit)
            .offset(offset)
        )
        return {
            "items": [self.summary(row) for row in rows],
            "total": total,
            "limit": limit,
            "offset": offset,
        }

    @staticmethod
    def summary(row):
        return {
            key: getattr(row, key)
            for key in (
                "id",
                "incident_id",
                "ambulance_id",
                "status",
                "estimated_distance_km",
                "estimated_arrival_minutes",
                "eta_source",
                "assigned_at",
                "accepted_at",
                "arrived_at",
                "patient_picked_up_at",
                "completed_at",
                "updated_at",
            )
        }

    def detail(self, dispatch_id):
        result = self.db.execute(
            select(Dispatch, Incident, Ambulance)
            .join(Incident, Dispatch.incident_id == Incident.id)
            .join(Ambulance, Dispatch.ambulance_id == Ambulance.id)
            .where(Dispatch.id == dispatch_id, Incident.demo_mode, Ambulance.demo_mode)
            .execution_options(populate_existing=True)
        ).one_or_none()
        require(result, "DISPATCH_NOT_FOUND", 404)
        row, incident, unit = result
        driver = self.role == "AMBULANCE_DRIVER" and unit.driver_user_id == self.actor
        victim = self.role == "VICTIM" and self.actor == (
            incident.victim_user_id
            or (incident.reported_by if incident.source != "WITNESS_REPORT" else None)
        )
        require(driver or victim or self.role == "ADMIN", "DISPATCH_NOT_FOUND", 404)
        view = self.summary(row)
        if (
            incident.status == "ACTIVE"
            and row.status in NEXT
            and row.status != "REQUESTED"
        ):
            view.update(
                location_updated_at=unit.location_updated_at, stale=not self.fresh(unit)
            )
            if not view["stale"]:
                view["ambulance_location"] = {
                    "latitude": unit.latitude,
                    "longitude": unit.longitude,
                }
            if (driver or self.role == "ADMIN") and confirmed_scene(incident):
                view["incident_location"] = {
                    "latitude": incident.latitude,
                    "longitude": incident.longitude,
                }
            if row.hospital_id:
                hospital = self.db.get(Hospital, row.hospital_id)
                if hospital.demo_mode:
                    view["destination"] = {
                        "id": hospital.id,
                        "name": hospital.name,
                        "latitude": hospital.latitude,
                        "longitude": hospital.longitude,
                        "demo_mode": True,
                    }
        return view
