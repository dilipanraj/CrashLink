"""Authenticated device registration scoped to the current profile."""

from datetime import datetime
from typing import Literal
from uuid import UUID

from fastapi import APIRouter, Depends, Query
from pydantic import Field
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from ..dependencies import get_current_user, get_db
from ..models import Device, User
from ..schemas.common import APIModel, SuccessEnvelope

router = APIRouter(tags=["devices"])


class DeviceCreate(APIModel):
    device_name: str = Field(min_length=1, max_length=120)
    platform: Literal["WEB"]


class DeviceRead(APIModel):
    id: UUID
    device_name: str
    platform: str
    last_seen_at: datetime


@router.get("/devices", response_model=SuccessEnvelope)
def list_devices(
    limit: int = Query(20, ge=1, le=100),
    offset: int = Query(0, ge=0),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    own = Device.user_id == user.id
    rows = db.scalars(
        select(Device)
        .where(own)
        .order_by(Device.last_seen_at.desc(), Device.id)
        .limit(limit)
        .offset(offset)
    ).all()
    return {
        "success": True,
        "message": "Devices returned",
        "data": {
            "items": [DeviceRead.model_validate(row) for row in rows],
            "total": db.scalar(select(func.count()).select_from(Device).where(own)),
            "limit": limit,
            "offset": offset,
        },
    }


@router.post("/devices", status_code=201, response_model=SuccessEnvelope)
def register_device(
    payload: DeviceCreate,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    row = Device(
        user_id=user.id, device_name=payload.device_name, platform=payload.platform
    )
    db.add(row)
    db.flush()
    result = DeviceRead.model_validate(row)
    db.commit()
    return {"success": True, "message": "Device registered", "data": result}
