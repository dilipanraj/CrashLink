"""Owned emergency-contact CRUD routes."""

from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..dependencies import get_current_user, get_db
from ..models import EmergencyContact, User
from ..schemas import ContactCreate, ContactRead, ContactUpdate, SuccessEnvelope


router = APIRouter(tags=["contacts"])


def _contact_read(contact: EmergencyContact) -> ContactRead:
    return ContactRead(
        id=str(contact.id),
        user_id=str(contact.user_id),
        name=contact.name,
        phone=contact.phone,
        relationship=contact.relationship,
        is_primary=contact.is_primary,
        created_at=contact.created_at,
    )


def _not_found() -> HTTPException:
    return HTTPException(
        status_code=status.HTTP_404_NOT_FOUND,
        detail={"message": "Emergency contact not found", "error_code": "CONTACT_NOT_FOUND"},
    )


def _owned_contact(db: Session, user: User, contact_id: UUID) -> EmergencyContact:
    contact = db.scalar(
        select(EmergencyContact).where(
            EmergencyContact.id == contact_id,
            EmergencyContact.user_id == user.id,
        )
    )
    if contact is None:
        raise _not_found()
    return contact


@router.get("/contacts", response_model=SuccessEnvelope)
def list_contacts(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    contacts = db.scalars(
        select(EmergencyContact)
        .where(EmergencyContact.user_id == current_user.id)
        .order_by(EmergencyContact.created_at, EmergencyContact.id)
    ).all()
    return {
        "success": True,
        "message": "Emergency contacts returned",
        "data": {
            "items": [_contact_read(contact) for contact in contacts],
            "total": len(contacts),
        },
    }


@router.post("/contacts", response_model=SuccessEnvelope, status_code=status.HTTP_201_CREATED)
def create_contact(
    payload: ContactCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    contact = EmergencyContact(user_id=current_user.id, **payload.model_dump())
    db.add(contact)
    db.commit()
    db.refresh(contact)
    return {
        "success": True,
        "message": "Emergency contact created",
        "data": _contact_read(contact),
    }


@router.patch("/contacts/{contact_id}", response_model=SuccessEnvelope)
def update_contact(
    contact_id: UUID,
    payload: ContactUpdate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    contact = _owned_contact(db, current_user, contact_id)
    updates = payload.model_dump(exclude_unset=True)
    for field in ("name", "phone", "relationship"):
        if field in updates and updates[field] is None:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail={"message": f"{field} cannot be null", "error_code": "INVALID_CONTACT_UPDATE"},
            )
    for field, value in updates.items():
        setattr(contact, field, value)
    if updates:
        db.add(contact)
        db.commit()
        db.refresh(contact)
    return {
        "success": True,
        "message": "Emergency contact updated",
        "data": _contact_read(contact),
    }


@router.delete("/contacts/{contact_id}", response_model=SuccessEnvelope)
def delete_contact(
    contact_id: UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    contact = _owned_contact(db, current_user, contact_id)
    db.delete(contact)
    db.commit()
    return {
        "success": True,
        "message": "Emergency contact deleted",
        "data": {"id": str(contact_id)},
    }

