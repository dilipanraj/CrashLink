"""Incident WebSocket router mount point."""

from fastapi import APIRouter


router = APIRouter(prefix="/ws", tags=["websocket"])

