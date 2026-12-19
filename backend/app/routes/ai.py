"""Register the returned router once under /api/v1 in the shared application."""

from datetime import datetime
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, BackgroundTasks, Depends
from fastapi.responses import JSONResponse
from pydantic import ConfigDict, ValidationError
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..database import get_db
from ..models import AIAssessment, User
from ..services.ai_service import Result, authorized, run_assessment


class AssessmentView(Result):
    model_config = ConfigDict(from_attributes=True)
    id: UUID
    incident_id: UUID
    created_at: datetime


def error(code, message, status=404):
    return JSONResponse(
        status_code=status,
        content={
            "success": False,
            "error_code": code,
            "message": message,
        },
    )


def create_ai_router(current_user, publish):
    """current_user authenticates via Supabase. publish is an async, audience-filtered callback."""
    router = APIRouter(prefix="/incidents", tags=["AI advisories"])

    @router.post("/{id}/ai-assess")
    def trigger(
        id: UUID,
        background_tasks: BackgroundTasks,
        actor: Annotated[User, Depends(current_user)],
        db: Annotated[Session, Depends(get_db)],
    ):
        if not authorized(db, id, actor.id, trigger=True):
            return error("INCIDENT_UNAVAILABLE", "Active incident unavailable")
        background_tasks.add_task(run_assessment, id, actor.id, publish)
        return {
            "success": True,
            "message": "Demo assessment queued",
            "data": {"incident_id": str(id), "queued": True},
        }

    @router.get("/{id}/ai-assessment")
    def latest(
        id: UUID,
        actor: Annotated[User, Depends(current_user)],
        db: Annotated[Session, Depends(get_db)],
    ):
        if not authorized(db, id, actor.id):
            return error("INCIDENT_UNAVAILABLE", "Incident unavailable")
        row = db.scalar(
            select(AIAssessment)
            .where(AIAssessment.incident_id == id)
            .order_by(AIAssessment.created_at.desc(), AIAssessment.id.desc())
            .limit(1)
        )
        if not row:
            return error("ASSESSMENT_UNAVAILABLE", "No assessment available")
        try:
            view = AssessmentView.model_validate(row)
        except ValidationError:
            return error("ASSESSMENT_UNAVAILABLE", "Invalid assessment", 500)
        return {
            "success": True,
            "message": "Latest demo advisory",
            "data": view.model_dump(mode="json"),
        }

    return router
