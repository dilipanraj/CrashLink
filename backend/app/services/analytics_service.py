"""Read-only PostgreSQL analytics. All six views share the same incident cohort."""

from typing import Literal

from pydantic import AwareDatetime, BaseModel, ConfigDict, Field, model_validator
from sqlalchemy import and_, case, extract, func, or_, select, tuple_
from sqlalchemy.orm import Session

from ..models import AmbulanceDispatch as D
from ..models import Incident as I
from ..utils.demo_data import LOCALITIES

Dataset = Literal["SYNTHETIC_DEMO", "LIVE_DEMO", "ALL_DEMO"]
Severity = Literal["UNKNOWN", "LOW", "MEDIUM", "HIGH", "CRITICAL"]
ZONE = "Asia/Kolkata"
LABELS = {
    "SYNTHETIC_DEMO": "Synthetic historical demonstration data",
    "LIVE_DEMO": "Live demonstration data",
    "ALL_DEMO": "Combined synthetic and live demonstration data",
}
LEVEL = func.coalesce(I.severity_level, "UNKNOWN")


class Filters(BaseModel):
    model_config = ConfigDict(extra="forbid")
    dataset: Dataset = "SYNTHETIC_DEMO"
    start_at: AwareDatetime | None = None
    end_at: AwareDatetime | None = None
    severity: Severity | None = None
    incident_type: (
        Literal["ROAD_ACCIDENT", "MEDICAL_EMERGENCY", "OTHER_EMERGENCY"] | None
    ) = None
    source: Literal["SIMULATED_CRASH", "MANUAL_SOS", "WITNESS_REPORT"] | None = None
    status: Literal["ACTIVE", "RESOLVED", "CANCELLED", "POSSIBLE_CRASH"] | None = None
    limit: int = Field(20, ge=1, le=100)
    offset: int = Field(0, ge=0)

    @model_validator(mode="after")
    def valid_range(self):
        if self.start_at and self.end_at and self.start_at >= self.end_at:
            raise ValueError("start_at must precede end_at")
        return self


def grid(latitude, longitude, scale):
    # Half-open degree cells, with the upper world edges included in the last cells.
    valid = and_(latitude.between(-90, 90), longitude.between(-180, 180))

    def index(value, edge):
        return func.least(func.floor(value * scale), edge * scale - 1)

    return valid, index(latitude, 90).label("y"), index(longitude, 180).label("x")


def duration(start, end, *conditions):
    return case((and_(end >= start, *conditions), extract("epoch", end - start)))


def statistics(expr):
    return func.count(expr), func.avg(expr), func.min(expr), func.max(expr)


def metric(row):
    count, mean, low, high = row
    return {"sample_size": count, "mean": mean, "min": low, "max": high}


class Analytics:
    def __init__(self, db: Session, filters: Filters, *, cells_per_degree=100):
        if cells_per_degree not in (10, 20, 50, 100):
            raise ValueError("Unsupported demo grid resolution")
        self.scale = cells_per_degree
        self.db = db
        self.filters = filters
        conditions = [I.demo_mode, I.status.in_(("ACTIVE", "RESOLVED"))]
        if filters.dataset != "ALL_DEMO":
            conditions.append(I.is_synthetic.is_(filters.dataset == "SYNTHETIC_DEMO"))
        if filters.start_at:
            conditions.append(I.detected_at >= filters.start_at)
        if filters.end_at:
            conditions.append(I.detected_at < filters.end_at)
        for column, value in [
            (LEVEL, filters.severity),
            (I.incident_type, filters.incident_type),
            (I.status, filters.status),
            (I.source, filters.source),
        ]:
            if value is not None:
                conditions.append(column == value)
        self.where = and_(*conditions)

    def result(self, **data):
        dataset = self.filters.dataset
        return {
            "dataset": dataset,
            "disclosure": LABELS[dataset],
            "timezone": ZONE,
            **data,
        }

    def summary(self):
        dimensions = [I.status, LEVEL, I.incident_type, I.source, I.is_synthetic]
        stmt = select(*dimensions, func.count()).where(self.where).group_by(*dimensions)
        counts = {
            k: {}
            for k in ("by_status", "by_severity", "by_type", "by_source", "by_dataset")
        }
        total = 0
        for status, severity, kind, source, synthetic, n in self.db.execute(stmt):
            total += n
            for mapping, key in zip(
                counts.values(),
                (
                    status,
                    severity,
                    kind,
                    source,
                    "SYNTHETIC_DEMO" if synthetic else "LIVE_DEMO",
                ),
                strict=True,
            ):
                mapping[key] = mapping.get(key, 0) + n
        return self.result(
            total=total,
            active=counts["by_status"].get("ACTIVE", 0),
            resolved=counts["by_status"].get("RESOLVED", 0),
            **counts,
        )

    def page(self, stmt, key="items"):
        # Window count keeps pagination stable without fetching unbounded groups.
        f = self.filters
        rows = (
            self.db.execute(
                stmt.add_columns(func.count().over().label("groups"))
                .offset(f.offset)
                .limit(f.limit)
            )
            .mappings()
            .all()
        )
        total = rows[0]["groups"] if rows else 0
        if not rows and f.offset:
            total = self.db.scalar(
                select(func.count()).select_from(stmt.order_by(None).subquery())
            )
        items = [{k: v for k, v in row.items() if k != "groups"} for row in rows]
        return self.result(total=total, limit=f.limit, offset=f.offset, **{key: items})

    def series(self, dimension):
        local = func.timezone(ZONE, I.detected_at)
        if dimension == "locations":
            # Never return untrusted address strings.
            labels = [name for name, _, _ in LOCALITIES]
            bucket = case(
                (I.location_name.in_(labels), I.location_name), else_="Other / unknown"
            ).label("location")
            order = [func.count().desc(), "location"]
        elif dimension == "hourly":
            bucket = extract("hour", local).label("hour")
            order = ["hour"]
        else:
            bucket = func.date(local).label("day")
            order = ["day"]
        stmt = (
            select(bucket, func.count().label("count"))
            .where(self.where)
            .group_by(bucket)
            .order_by(*order)
        )
        return self.page(stmt)

    def hotspots(self):
        valid, y, x = grid(I.latitude, I.longitude, self.scale)
        levels = Severity.__args__
        stmt = (
            select(
                y,
                x,
                func.count().label("count"),
                *(func.count().filter(LEVEL == level).label(level) for level in levels),
            )
            .where(self.where, valid)
            .group_by(y, x)
            .order_by(func.count().desc(), "y", "x")
        )
        result = self.page(stmt, "points")
        result["grid_degrees"] = 1 / self.scale
        for point in result["points"]:
            point["latitude"] = (point.pop("y") + 0.5) / self.scale
            point["longitude"] = (point.pop("x") + 0.5) / self.scale
            point["weight"] = point["count"]
            point["by_severity"] = {level: point.pop(level) for level in levels}
        return result

    def response_times(self):
        resolution = duration(
            I.confirmed_at,
            I.resolved_at,
            I.status == "RESOLVED",
            I.confirmed_at >= I.detected_at,
        )
        resolved = self.db.execute(
            select(*statistics(resolution)).where(self.where)
        ).one()
        # Missing intermediate stages do not imply zero duration. Reject any
        # inverted recorded pair, including one spanning a missing stage.
        stages = [
            I.detected_at,
            I.confirmed_at,
            D.assigned_at,
            D.accepted_at,
            D.arrived_at,
            D.patient_picked_up_at,
            D.completed_at,
            I.resolved_at,
        ]
        ordered = and_(
            *(
                or_(a.is_(None), b.is_(None), a <= b)
                for pos, a in enumerate(stages)
                for b in stages[pos + 1 :]
            )
        )
        response = duration(
            D.assigned_at,
            D.arrived_at,
            ordered,
            D.status.in_(
                ("ON_SCENE", "PATIENT_PICKED_UP", "TRANSPORTING", "COMPLETED")
            ),
        )
        rows = self.db.execute(
            select(D.status, func.count(), *statistics(response))
            .select_from(I)
            .join(D, D.incident_id == I.id)
            .where(self.where)
            .group_by(func.grouping_sets(D.status, tuple_()))
        ).all()
        by_status = {row[0]: row[1] for row in rows if row[0]}
        totals = next(row for row in rows if row[0] is None)
        return self.result(
            unit="seconds",
            dispatches=totals[1],
            by_dispatch_status=by_status,
            response=metric(totals[2:]),
            resolution=metric(resolved),
        )
