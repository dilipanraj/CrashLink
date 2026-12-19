"""Deterministic geographic helpers for matching and privacy-safe display."""

from __future__ import annotations

import math


EARTH_RADIUS_KM = 6371.0088
BLUR_CELL_METRES = 200.0


def _validate_coordinates(latitude: float, longitude: float) -> None:
    if not -90 <= latitude <= 90:
        raise ValueError("latitude must be between -90 and 90")
    if not -180 <= longitude <= 180:
        raise ValueError("longitude must be between -180 and 180")


def haversine_km(
    latitude_1: float,
    longitude_1: float,
    latitude_2: float,
    longitude_2: float,
) -> float:
    """Return the great-circle distance in kilometres."""

    _validate_coordinates(latitude_1, longitude_1)
    _validate_coordinates(latitude_2, longitude_2)
    lat1, lat2 = math.radians(latitude_1), math.radians(latitude_2)
    d_lat = math.radians(latitude_2 - latitude_1)
    d_lon = math.radians(longitude_2 - longitude_1)
    value = math.sin(d_lat / 2) ** 2 + math.cos(lat1) * math.cos(lat2) * math.sin(d_lon / 2) ** 2
    return EARTH_RADIUS_KM * 2 * math.atan2(math.sqrt(value), math.sqrt(1 - value))


def haversine_distance_km(*args: float) -> float:
    """Descriptive alias for callers that prefer the full helper name."""

    return haversine_km(*args)


def haversine_distance(*args: float) -> float:
    """Short alias for the great-circle distance helper."""

    return haversine_km(*args)


def blur_location(
    latitude: float,
    longitude: float,
    *,
    cell_metres: float = BLUR_CELL_METRES,
) -> dict[str, float | int]:
    """Snap coordinates to a deterministic roughly-200m cell centre.

    The returned point is a display area, not a claim of the exact incident
    location. A stable grid avoids moving the displayed pin between requests.
    """

    _validate_coordinates(latitude, longitude)
    if cell_metres <= 0:
        raise ValueError("cell_metres must be positive")
    latitude_step = cell_metres / 111_320.0
    longitude_scale = max(math.cos(math.radians(latitude)), 0.01)
    longitude_step = cell_metres / (111_320.0 * longitude_scale)
    blurred_latitude = (math.floor(latitude / latitude_step) + 0.5) * latitude_step
    blurred_longitude = (math.floor(longitude / longitude_step) + 0.5) * longitude_step
    return {
        "latitude": round(max(-90.0, min(90.0, blurred_latitude)), 6),
        "longitude": round(max(-180.0, min(180.0, blurred_longitude)), 6),
        "radius_m": int(round(cell_metres)),
    }


def blur_coordinates(latitude: float, longitude: float) -> tuple[float, float]:
    """Tuple-returning compatibility helper for map consumers."""

    point = blur_location(latitude, longitude)
    return float(point["latitude"]), float(point["longitude"])

