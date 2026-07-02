from __future__ import annotations

import re
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.core.security import (
    credential_fingerprint,
    generate_temporary_password,
    hash_password,
)
from app.models import Candidate, Credential
from app.schemas import (
    CredentialGenerateRequest,
    CredentialGenerated,
    CredentialRead,
    MessageResponse,
)
from app.services.activity import log_activity
from app.services.email import email_service, load_active_smtp

router = APIRouter(prefix="/credentials", tags=["Credentials"])


def username_for(candidate: Candidate) -> str:
    base = re.sub(r"[^a-z0-9]+", ".", candidate.name.lower()).strip(".")
    suffix = re.sub(r"[^a-zA-Z0-9]+", "", candidate.candidate_id).lower()
    return f"{base}.{suffix}"[:160]


async def generate_for_candidate(
    db: AsyncSession, candidate: Candidate
) -> tuple[Credential, str]:
    temporary_password = generate_temporary_password()
    credential = await db.scalar(
        select(Credential).where(Credential.candidate_id == candidate.id)
    )
    if credential:
        credential.password_hash = hash_password(temporary_password)
        credential.secret_fingerprint = credential_fingerprint(temporary_password)
        credential.must_reset = True
        credential.generated_at = datetime.now(timezone.utc)
    else:
        credential = Credential(
            candidate_id=candidate.id,
            username=username_for(candidate),
            password_hash=hash_password(temporary_password),
            secret_fingerprint=credential_fingerprint(temporary_password),
            must_reset=True,
        )
        db.add(credential)
    await db.flush()
    return credential, temporary_password


@router.post("/generate", response_model=CredentialGenerated, status_code=status.HTTP_201_CREATED)
async def generate_credentials(
    payload: CredentialGenerateRequest,
    db: AsyncSession = Depends(get_db),
) -> CredentialGenerated:
    candidate = await db.get(Candidate, payload.candidate_id)
    if not candidate:
        raise HTTPException(status_code=404, detail="Candidate not found")
    credential, temporary_password = await generate_for_candidate(db, candidate)
    if payload.email_credentials:
        await email_service.send(
            to=candidate.email,
            subject="Your Fraction Labs credentials",
            html=(
                f"<p>Hello {candidate.name},</p>"
                f"<p>Username: <strong>{credential.username}</strong><br>"
                f"Temporary password: <strong>{temporary_password}</strong></p>"
                "<p>Please change this password when you first sign in.</p>"
            ),
            smtp=await load_active_smtp(db),
        )
        credential.last_emailed_at = datetime.now(timezone.utc)
    await log_activity(
        db,
        action="credentials_generated",
        entity_type="credential",
        entity_id=credential.id,
        description=f"Generated credentials for {candidate.name}",
        metadata={"emailed": payload.email_credentials},
    )
    await db.commit()
    await db.refresh(credential)
    response = CredentialGenerated.model_validate(credential)
    response.temporary_password = temporary_password
    return response


@router.get("", response_model=list[CredentialRead])
async def list_credentials(db: AsyncSession = Depends(get_db)) -> list[Credential]:
    return list((await db.scalars(select(Credential).order_by(Credential.created_at.desc()))).all())


@router.post("/{credential_id}/email", response_model=MessageResponse)
async def email_new_credentials(
    credential_id: str, db: AsyncSession = Depends(get_db)
) -> MessageResponse:
    credential = await db.get(Credential, credential_id)
    if not credential:
        raise HTTPException(status_code=404, detail="Credential not found")
    candidate = await db.get(Candidate, credential.candidate_id)
    if not candidate:
        raise HTTPException(status_code=404, detail="Candidate not found")
    credential, temporary_password = await generate_for_candidate(db, candidate)
    await email_service.send(
        to=candidate.email,
        subject="Your refreshed Fraction Labs credentials",
        html=(
            f"<p>Hello {candidate.name},</p>"
            f"<p>Username: <strong>{credential.username}</strong><br>"
            f"Temporary password: <strong>{temporary_password}</strong></p>"
        ),
        smtp=await load_active_smtp(db),
    )
    credential.last_emailed_at = datetime.now(timezone.utc)
    await log_activity(
        db,
        action="credentials_emailed",
        entity_type="credential",
        entity_id=credential.id,
        description=f"Regenerated and emailed credentials to {candidate.name}",
    )
    await db.commit()
    return MessageResponse(message="New credentials generated and emailed")

