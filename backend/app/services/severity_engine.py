"""Deterministic, non-diagnostic incident urgency scoring."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any

from ..schemas.enums import IncidentSource, SeverityLevel


@dataclass(frozen=True)
class SeverityResult:
    score: int
    level: SeverityLevel
    reasons: tuple[str, ...]

    def as_dict(self) -> dict[str, Any]:
        return {
            "severity_score": self.score,
            "severity_level": self.level.value,
            "severity_reasons": list(self.reasons),
        }


_OBSERVATION_WEIGHTS = {
    "fire": (35, "Reported observation includes fire"),
    "smoke": (20, "Reported observation includes smoke"),
    "trapped": (30, "Reported observation includes a trapped person"),
    "not responding": (35, "Reported observation says a person is not responding"),
    "unconscious": (35, "Reported observation says a person is unconscious"),
    "bleeding": (25, "Reported observation includes bleeding"),
    "rollover": (25, "Reported observation includes a rollover"),
    "collision": (15, "Reported observation includes a collision"),
    "crash": (15, "Reported observation includes a crash"),
    "hazard": (15, "Reported observation includes a scene hazard"),
    "blocked": (10, "Reported observation says the roadway is blocked"),
}


def _as_source(source: IncidentSource | str) -> str:
    return source.value if isinstance(source, IncidentSource) else str(source)


def assess_severity(
    *,
    source: IncidentSource | str,
    incident_type: str | None = None,
    description: str | None = None,
    reported_victim_count: int | None = None,
    sensor_summary: dict[str, Any] | None = None,
) -> SeverityResult:
    """Score observations without diagnosing injury or suppressing an SOS.

    Missing evidence returns ``UNKNOWN``. A credible manual SOS remains an
    actionable incident regardless of this advisory score; the engine never
    turns a report into a cancellation or prevents alert/workflow creation.
    """

    source_value = _as_source(source)
    description_text = (description or "").strip().lower()
    sensors = sensor_summary or {}
    reasons: list[str] = []
    score = 0
    evidence = False

    if source_value == IncidentSource.MANUAL_SOS.value:
        reasons.append("Manual SOS is a credible user activation and remains actionable")
        score += 20
    elif source_value == IncidentSource.WITNESS_REPORT.value:
        reasons.append("Witness report received; coordination must not be suppressed")
        score += 10
    elif source_value == IncidentSource.SIMULATED_CRASH.value:
        reasons.append("Simulated crash report is advisory until confirmation")
        score += 5

    if incident_type:
        reasons.append(f"Incident category: {incident_type}")

    if reported_victim_count is not None and reported_victim_count > 0:
        evidence = True
        points = min(reported_victim_count * 15, 45)
        score += points
        reasons.append(f"Reported victim count: {reported_victim_count}")

    for phrase, (points, reason) in _OBSERVATION_WEIGHTS.items():
        if phrase in description_text:
            evidence = True
            score += points
            reasons.append(reason)

    for key, value in sensors.items():
        if value in (None, False, "", [], {}):
            continue
        evidence = True
        normalized_key = str(key).replace("_", " ")
        if isinstance(value, bool):
            reasons.append(f"Reported sensor observation: {normalized_key}")
            score += 15
        elif isinstance(value, (int, float)) and value > 0:
            reasons.append(f"Reported sensor observation: {normalized_key}={value}")
            score += min(20, int(value) * 5)
        else:
            reasons.append(f"Reported sensor observation: {normalized_key}={value}")
            score += 10

    if not evidence:
        reasons.append("Insufficient observable evidence for deterministic urgency scoring")
        return SeverityResult(
            score=0,
            level=SeverityLevel.UNKNOWN,
            reasons=tuple(reasons),
        )

    score = min(score, 100)
    if score >= 80:
        level = SeverityLevel.CRITICAL
    elif score >= 50:
        level = SeverityLevel.HIGH
    elif score >= 25:
        level = SeverityLevel.MEDIUM
    else:
        level = SeverityLevel.LOW
    return SeverityResult(score=score, level=level, reasons=tuple(reasons))


def calculate_severity(**kwargs: Any) -> SeverityResult:
    """Compatibility alias for callers that use a calculation verb."""

    return assess_severity(**kwargs)

