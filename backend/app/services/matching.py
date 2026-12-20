"""Post-commit responder matching for active, located demo incidents."""

import logging
from datetime import UTC, datetime

from sqlalchemy import select
from starlette.concurrency import run_in_threadpool

from ..models import Incident
from .ambulance_service import confirmed_scene
from .responder_service import invite_nearby_responders

logger = logging.getLogger(__name__)


def match_active_incident(incident_id, settings):
    from ..database import SessionLocal

    with SessionLocal.begin() as db:
        incident = db.scalar(
            select(Incident).where(Incident.id == incident_id).with_for_update()
        )
        if (
            incident is None
            or incident.status != "ACTIVE"
            or incident.is_synthetic
            or not incident.demo_mode
            or not confirmed_scene(incident)
        ):
            return []
        return invite_nearby_responders(
            db,
            incident,
            radius_km=settings.responder_initial_radius_km,
            stale_seconds=settings.gps_stale_seconds,
            now=datetime.now(UTC),
        )


async def match_and_publish(incident_id, settings, publish):
    from ..routes.websocket import make_incident_event

    try:
        inserted = await run_in_threadpool(match_active_incident, incident_id, settings)
        for response_id, recipient in inserted:
            await publish(
                make_incident_event(
                    "RESPONDER_INVITED",
                    incident_id,
                    {
                        "response_id": str(response_id),
                        "recipient_user_id": str(recipient),
                    },
                )
            )
    except Exception as exc:
        # A retry of the authorized activation or location update can recover.
        logger.warning("Post-commit responder matching failed: %s", type(exc).__name__)
