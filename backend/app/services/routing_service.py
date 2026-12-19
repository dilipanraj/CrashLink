"""Demo estimates only. No directions, traffic data or external routing calls."""

from math import asin, ceil, cos, isfinite, radians, sin, sqrt


def haversine_km(lat1, lon1, lat2, lon2):
    a, b = radians(lat1), radians(lat2)
    chord = sin((b - a) / 2) ** 2 + cos(a) * cos(b) * sin(radians(lon2 - lon1) / 2) ** 2
    return 12742 * asin(sqrt(min(1, max(0, chord))))


def estimate(distance, speed):
    if not isfinite(speed) or speed <= 0:
        raise ValueError("Expected a positive demo speed")
    return {
        "estimated_distance_km": round(distance, 2),
        "estimated_arrival_minutes": ceil(distance * 60 / speed),
        "eta_source": "HAVERSINE_ASSUMED_SPEED",
    }
