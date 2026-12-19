"""Authenticated user profile routes."""

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from ..dependencies import get_current_user, get_db
from ..models import User
from ..schemas import SuccessEnvelope, UserRead, UserUpdate



router = APIRouter(tags=["users"])


def _user_read(user: User) -> UserRead:
    return UserRead(
        id=str(user.id),
        full_name=user.full_name,
        email=user.email,
        phone=user.phone,
        role=user.role,
        blood_group=user.blood_group,
        medical_notes=user.medical_notes,
        preferred_language=user.preferred_language,
        is_active=user.is_active,
        created_at=user.created_at,
        updated_at=user.updated_at,
    )


@router.get("/users/me", response_model=SuccessEnvelope)
def read_me(current_user: User = Depends(get_current_user)):
    return {
        "success": True,
        "message": "Profile returned",
        "data": _user_read(current_user),
    }


@router.patch("/users/me", response_model=SuccessEnvelope)
def update_me(
    payload: UserUpdate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    updates = payload.model_dump(exclude_unset=True)
    for field in ("full_name", "preferred_language"):
        if field in updates and updates[field] is None:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail={"message": f"{field} cannot be null", "error_code": "INVALID_PROFILE_UPDATE"},
            )

    for field, value in updates.items():
        setattr(current_user, field, value)
    if updates:
        db.add(current_user)
        db.commit()
        db.refresh(current_user)
    return {
        "success": True,
        "message": "Profile updated",
        "data": _user_read(current_user),
    }

