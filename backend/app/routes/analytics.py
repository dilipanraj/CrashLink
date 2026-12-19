"""Admin-only demo analytics, mounted under /api/v1 by the shared app."""

from datetime import date
from typing import Annotated, Generic, TypeVar

from fastapi import APIRouter, Depends, Query, Response
from fastapi.responses import JSONResponse
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..database import get_db
from ..models import User
from ..services.analytics_service import Analytics, Dataset, Filters

T = TypeVar("T")


class Envelope(BaseModel, Generic[T]):
    success: bool
    message: str
    data: T


class Data(BaseModel):
    dataset: Dataset
    disclosure: str
    timezone: str


class Summary(Data):
    total: int
    active: int
    resolved: int
    by_status: dict[str, int]
    by_severity: dict[str, int]
    by_type: dict[str, int]
    by_source: dict[str, int]
    by_dataset: dict[str, int]


class Page(Data):
    total: int
    limit: int
    offset: int


class Point(BaseModel):
    latitude: float
    longitude: float
    weight: int
    count: int
    by_severity: dict[str, int]


class Hotspots(Page):
    grid_degrees: float
    points: list[Point]


class Hour(BaseModel):
    hour: int
    count: int


class Day(BaseModel):
    day: date
    count: int


class Area(BaseModel):
    location: str
    count: int


class Hourly(Page):
    items: list[Hour]


class Daily(Page):
    items: list[Day]


class Locations(Page):
    items: list[Area]


class Metric(BaseModel):
    sample_size: int
    mean: float | None
    min: float | None
    max: float | None


class Times(Data):
    unit: str
    dispatches: int
    by_dispatch_status: dict[str, int]
    response: Metric
    resolution: Metric


def create_analytics_router(current_user, *, cells_per_degree=100):
    router = APIRouter(prefix="/analytics", tags=["Demo analytics"])

    def register(name, model, operation):
        @router.get(
            "/" + name, name="analytics_" + name, response_model=Envelope[model]
        )
        def report(
            response: Response,
            filters: Annotated[Filters, Query()],
            actor: Annotated[User, Depends(current_user)],
            db: Annotated[Session, Depends(get_db)],
        ):
            allowed = db.scalar(
                select(User.id).where(
                    User.id == actor.id, User.is_active, User.role == "ADMIN"
                )
            )
            if not allowed:
                return JSONResponse(
                    status_code=403,
                    content={
                        "success": False,
                        "message": "Active administrator required",
                        "error_code": "FORBIDDEN",
                    },
                )
            response.headers["Cache-Control"] = "private, no-store"
            service = Analytics(db, filters, cells_per_degree=cells_per_degree)
            return {
                "success": True,
                "message": "Demonstration analytics",
                "data": operation(service),
            }

    register("summary", Summary, Analytics.summary)
    register("hotspots", Hotspots, Analytics.hotspots)
    register("hourly", Hourly, lambda s: s.series("hourly"))
    register("daily", Daily, lambda s: s.series("daily"))
    register("locations", Locations, lambda s: s.series("locations"))
    register("response-times", Times, Analytics.response_times)
    return router
