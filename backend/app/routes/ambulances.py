"""Mount once under /api/v1. Inject verified users and an audience-filtered async publisher."""

import asyncio
import logging
import os
from collections.abc import Callable
from datetime import UTC, datetime
from typing import Annotated, Literal
from uuid import UUID

from dotenv import dotenv_values
from fastapi import APIRouter, BackgroundTasks, Depends, Header, Query
from fastapi.encoders import jsonable_encoder
from fastapi.responses import JSONResponse
from pydantic import AwareDatetime, BaseModel, ConfigDict, Field
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from ..database import ENV_FILE, get_db
from ..models import User
from ..services.ambulance_service import AmbulanceService, DispatchError


class Body(BaseModel):
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)


class Location(Body):
    latitude: float = Field(strict=True, ge=-90, le=90)
    longitude: float = Field(strict=True, ge=-180, le=180)
    accuracy: float = Field(strict=True, ge=0)
    location_updated_at: AwareDatetime | None = None


class Availability(Body):
    status: Literal["AVAILABLE", "OFFLINE"]


class Reservation(Body):
    incident_id: UUID
    ambulance_id: UUID | None = None


class Transition(Body):
    status: Literal[
        "ACCEPTED",
        "DECLINED",
        "EN_ROUTE",
        "ON_SCENE",
        "PATIENT_PICKED_UP",
        "TRANSPORTING",
        "COMPLETED",
        "CANCELLED",
    ]


async def deliver(publish, event):
    try:
        await asyncio.wait_for(publish(event), timeout=3)
    except Exception:  # noqa: BLE001 - isolate publisher failures after commit
        logging.getLogger(__name__).warning(
            "Dispatch notification unavailable. Refetch via REST."
        )


def create_ambulance_router(current_user, publish):
    router = APIRouter(tags=["Demo ambulance dispatch"])
    settings = dotenv_values(ENV_FILE, interpolate=False)
    stale = int(os.getenv("GPS_STALE_SECONDS", settings.get("GPS_STALE_SECONDS", "60")))
    speed = float(
        os.getenv("AMBULANCE_SPEED_KMH", settings.get("AMBULANCE_SPEED_KMH", "30"))
    )

    def transaction(
        tasks: BackgroundTasks,
        actor: Annotated[User, Depends(current_user)],
        db: Annotated[Session, Depends(get_db)],
    ):
        def run(operation):
            try:
                service = AmbulanceService(
                    db, actor.id, stale_seconds=stale, speed=speed
                )
                data = jsonable_encoder(
                    operation(service),
                    custom_encoder={datetime: lambda t: t.astimezone(UTC).isoformat()},
                )
                db.commit()
            except (DispatchError, SQLAlchemyError) as exc:
                db.rollback()
                if isinstance(exc, DispatchError):
                    error = exc
                elif getattr(getattr(exc, "orig", None), "sqlstate", None) in (
                    "23505",
                    "40001",
                    "40P01",
                ):
                    error = DispatchError("DISPATCH_CONFLICT")
                else:
                    error = DispatchError("DISPATCH_STORAGE_UNAVAILABLE", 503)
                return JSONResponse(
                    status_code=error.status,
                    content={
                        "success": False,
                        "message": str(error),
                        "error_code": error.code,
                    },
                )
            for event in service.events:
                tasks.add_task(deliver, publish, event)
            return {"success": True, "message": "Demo ambulance", "data": data}

        return run

    Run = Annotated[Callable, Depends(transaction)]

    @router.get("/ambulances/me")
    def me(run: Run):
        return run(lambda s: s.unit_view(s.own()))

    @router.patch("/ambulances/me/availability")
    def availability(body: Availability, run: Run):
        return run(lambda s: s.availability(body.status))

    @router.patch("/ambulances/me/location")
    def location(body: Location, run: Run):
        return run(lambda s: s.location(body))

    @router.get("/ambulances/nearby")
    def nearby(
        incident_id: UUID,
        run: Run,
        limit: int = Query(20, ge=1, le=100),
        offset: int = Query(0, ge=0),
    ):
        return run(lambda s: s.nearby(incident_id, limit, offset))

    @router.post("/ambulances/dispatch")
    def dispatch(
        body: Reservation,
        run: Run,
        idempotency_key: Annotated[UUID | None, Header()] = None,
    ):
        return run(
            lambda s: s.summary(
                s.reserve(body.incident_id, body.ambulance_id, idempotency_key)
            )
        )

    @router.get("/dispatches/me")
    def history(
        run: Run, limit: int = Query(20, ge=1, le=100), offset: int = Query(0, ge=0)
    ):
        return run(lambda s: s.history(limit, offset))

    @router.get("/dispatches/{id}")
    def detail(id: UUID, run: Run):
        return run(lambda s: s.detail(id))

    @router.patch("/dispatches/{id}/status")
    def transition(id: UUID, body: Transition, run: Run):
        return run(lambda s: s.summary(s.transition(id, body.status)))

    return router
