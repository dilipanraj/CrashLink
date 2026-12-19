"""Advisory-only assessments. The provider has no tools or access to ORM objects."""

import asyncio
import logging
import os
import re
from dataclasses import dataclass, field
from datetime import UTC, datetime
from pathlib import Path
from typing import Literal
from uuid import UUID

import httpx
from dotenv import dotenv_values
from google import genai
from google.genai import types
from pydantic import BaseModel, ConfigDict, Field, ValidationError, model_validator
from sqlalchemy import select

from ..models import AIAssessment, Incident, IncidentEvent, User

log = logging.getLogger(__name__)
EVENT = "AI_ASSESSMENT_COMPLETED"
DEFAULT_MODEL = "gemini-3.1-flash-lite"
Urgency = Literal["UNKNOWN", "LOW", "MEDIUM", "HIGH", "CRITICAL"]
Capability = Literal[
    "EMERGENCY_DEPARTMENT", "TRAUMA_CARE", "CT_SCAN", "BLOOD_BANK", "ICU", "SURGERY"
]
Status = Literal["COMPLETED", "FALLBACK", "FAILED"]


class Strict(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True, frozen=True)


class Facts(Strict):
    # Only these three fields can leave the process. Never include free text or IDs.
    incident_type: Literal["ROAD_ACCIDENT", "MEDICAL_EMERGENCY", "OTHER_EMERGENCY"]
    source: Literal["MANUAL_SOS", "SIMULATED_CRASH", "WITNESS_REPORT"]
    reported_victim_count: int | None = Field(default=None, ge=1, le=100)

    @classmethod
    def from_incident(cls, incident):
        n = incident.reported_victim_count
        return cls(
            incident_type=incident.incident_type,
            source=incident.source,
            reported_victim_count=n if type(n) is int and 1 <= n <= 100 else None,
        )


class Translations(Strict):
    en: str = Field(min_length=1, max_length=240)
    ta: str = Field(min_length=1, max_length=300)
    hi: str = Field(min_length=1, max_length=300)


class Advisory(Strict):
    urgency_level: Urgency
    incident_summary: str = Field(min_length=1, max_length=240)
    suggested_capabilities: list[Capability] = Field(max_length=6)
    uncertainty_notes: str = Field(min_length=1, max_length=300)
    translated_summary: Translations

    @model_validator(mode="after")
    def consistent(self):
        if len(set(self.suggested_capabilities)) != len(self.suggested_capabilities):
            raise ValueError("Repeated capability")
        if self.incident_summary != self.translated_summary.en:
            raise ValueError("English summary mismatch")
        if (
            not re.search("[a-zA-Z]", self.incident_summary)
            or not re.search("[அ-ஹ]", self.translated_summary.ta)
            or not re.search("[अ-ह]", self.translated_summary.hi)
        ):
            raise ValueError("Translation script missing")
        return self


class Result(Advisory):
    status: Status
    model_name: str = Field(min_length=1, max_length=100)


@dataclass(frozen=True)
class Settings:
    key: str = field(default="", repr=False)
    model: str = DEFAULT_MODEL
    timeout: float = 20.0

    @classmethod
    def load(cls):
        cfg = {
            **dotenv_values(Path(__file__).resolve().parents[2] / ".env", interpolate=False),
            **os.environ,
        }
        try:
            seconds = float(cfg.get("GEMINI_TIMEOUT_SECONDS") or cls.timeout)
        except ValueError:
            seconds = cls.timeout
        return cls(
            cfg.get("GEMINI_API_KEY") or "",
            cfg.get("GEMINI_MODEL") or DEFAULT_MODEL,
            seconds if 0.1 <= seconds <= 30 else cls.timeout,
        )


# Closed, reviewed phrases prevent free-form diagnoses or instructions in any language.
LABELS = {
    "ROAD_ACCIDENT": ("road accident", "சாலை விபத்து", "सड़क दुर्घटना"),
    "MEDICAL_EMERGENCY": ("medical emergency", "மருத்துவ அவசரநிலை", "चिकित्सा आपातस्थिति"),
    "OTHER_EMERGENCY": ("emergency", "அவசரநிலை", "आपातस्थिति"),
}
UNCERTAIN = "Unverified demo report. No clinical findings are available."


def phrases(facts):
    en, ta, hi = LABELS[facts.incident_type]
    n = facts.reported_victim_count
    return Translations(
        en=f"Demo: simulated {en}." + (f" Reported people affected: {n}." if n else ""),
        ta=f"செயல்விளக்கம்: உருவகப்படுத்தப்பட்ட {ta}."
        + (f" பாதிக்கப்பட்டதாகக் கூறப்படும் நபர்கள்: {n}." if n else ""),
        hi=f"प्रदर्शन: काल्पनिक {hi}।" + (f" बताए गए प्रभावित लोगों की संख्या: {n}।" if n else ""),
    )


class Decision(Strict):
    """Small provider payload. All free-form text is assembled locally."""
    urgency_level: Urgency
    suggested_capabilities: list[Capability] = Field(max_length=6)


def validate_response(raw, facts, model):
    decision = Decision.model_validate_json(raw)
    summary = phrases(facts)
    return Result(
        **decision.model_dump(),
        incident_summary=summary.en,
        translated_summary=summary,
        uncertainty_notes=UNCERTAIN,
        status="COMPLETED",
        model_name=model,
    )


def fallback(facts, reason):
    summary = phrases(facts)
    return Result(
        status="FALLBACK",
        model_name="local-v1",
        urgency_level="UNKNOWN",
        suggested_capabilities=[],
        incident_summary=summary.en,
        translated_summary=summary,
        uncertainty_notes=f"Local fallback ({reason}). {UNCERTAIN}",
    )


async def generate(settings, facts):
    options = types.HttpOptions(
        base_url="https://generativelanguage.googleapis.com",
        # Google rejects shorter provider deadlines. wait_for still enforces the local limit.
        timeout=max(10_000, int(settings.timeout * 1000)),
        retry_options=types.HttpRetryOptions(attempts=1),
    )
    instructions = (
        "Synthetic demo. Advisory urgency and hospital capabilities only. "
        "If insufficient facts, return UNKNOWN and []. No diagnosis or dispatch."
    )
    content = facts.model_dump_json(exclude_none=True)
    config = types.GenerateContentConfig(
        system_instruction=instructions,
        response_mime_type="application/json",
        response_json_schema=Decision.model_json_schema(),
        max_output_tokens=128,
        thinking_config=types.ThinkingConfig(thinking_level="MINIMAL")
        if settings.model == DEFAULT_MODEL else None,
        candidate_count=1,
        automatic_function_calling=types.AutomaticFunctionCallingConfig(disable=True),
    )
    async with genai.Client(
        api_key=settings.key, vertexai=False, http_options=options
    ).aio as client:
        response = await client.models.generate_content(
            model=settings.model, contents=content, config=config
        )
        return response.text


async def assess(facts: Facts, settings=None) -> Result:
    if settings is None:
        try:
            settings = Settings.load()
        except (OSError, ValueError):
            return fallback(facts, "configuration unavailable")
    if not settings.key.strip():
        return fallback(facts, "Gemini is not configured")
    if not re.fullmatch(r"gemini-[0-9]+(?:\.[0-9]+)?-flash(?:-lite)?", settings.model):
        return fallback(facts, "unsupported configuration")
    try:
        raw = await asyncio.wait_for(generate(settings, facts), timeout=settings.timeout)
        return validate_response(raw, facts, settings.model)
    except (ValidationError, ValueError):
        reason = "invalid structured output"
    except (TimeoutError, httpx.TimeoutException):
        reason = "request timed out"
    except Exception as exc:  # noqa: BLE001 - isolate provider failures without logging response bodies
        code = getattr(exc, "code", None)
        if type(code) is int and 400 <= code <= 599:
            log.warning("Gemini HTTP %d", code)
        else:
            log.warning("Gemini transport or SDK error: %s", type(exc).__name__)
        reason = {
            400: "provider rejected request",
            401: "authentication failed",
            403: "authentication failed",
            429: "quota or rate limit reached",
            504: "provider deadline exceeded",
        }.get(code, "provider unavailable")
    log.warning("AI fallback: %s", reason)
    return fallback(facts, reason)


def authorized(session, incident_id, actor_id, *, trigger=False, lock=False):
    """Fail closed. The caller supplies a verified profile ID, never a client role."""
    stmt = select(Incident).where(Incident.id == incident_id, Incident.demo_mode.is_(True))
    incident = session.scalar(stmt.with_for_update() if lock else stmt)
    actor = session.get(User, actor_id)
    if not incident or not actor or not actor.is_active:
        return None
    owner = actor.role == "VICTIM" and actor.id in (incident.reported_by, incident.victim_user_id)
    if not owner and actor.role != "ADMIN":
        return None
    if trigger and incident.status != "ACTIVE":
        return None
    return incident


def _snapshot(factory, incident_id, actor_id):
    with factory() as session:
        incident = authorized(session, incident_id, actor_id, trigger=True)
        return Facts.from_incident(incident) if incident else None


def _persist(factory, incident_id, actor_id, facts, result):
    with factory.begin() as session:
        incident = authorized(session, incident_id, actor_id, trigger=True, lock=True)
        if not incident or Facts.from_incident(incident) != facts:
            return None
        now = datetime.now(UTC)
        row = AIAssessment(incident_id=incident_id, created_at=now, **result.model_dump())
        session.add(row)
        session.flush()
        data = {"assessment_id": str(row.id), "status": result.status}
        session.add(
            IncidentEvent(
                incident_id=incident_id,
                actor_user_id=actor_id,
                event_type=EVENT,
                message="Demo advisory assessment completed.",
                event_metadata=data,
                created_at=now,
            )
        )
    return {
        "event": EVENT,
        "incident_id": str(incident_id),
        "data": data,
        "timestamp": now.isoformat().replace("+00:00", "Z"),
    }


async def run_assessment(incident_id: UUID, actor_id: UUID, publish, factory=None):
    """Schedule after incident commit. Never share a request session with this job."""
    try:
        if factory is None:
            from ..database import SessionLocal

            factory = SessionLocal
        facts = await asyncio.to_thread(_snapshot, factory, incident_id, actor_id)
        if facts is None:
            return
        result = await assess(facts)
        event = await asyncio.to_thread(_persist, factory, incident_id, actor_id, facts, result)
    except Exception:  # noqa: BLE001 - background failures must not propagate to SOS
        log.error("Advisory job failed before notification")
        return
    if event:
        try:
            await asyncio.wait_for(publish(event), timeout=3)
        except Exception:  # noqa: BLE001 - background failures must not propagate to SOS
            log.warning("Advisory committed; notification unavailable")
