from __future__ import annotations

from datetime import datetime, timezone
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.models import Candidate, Document, Email, EmailStatus
from app.schemas import EmailRead, EmailSendRequest, MessageResponse
from app.services.activity import log_activity
from app.services.documents import replace_placeholders
from app.services.email import Attachment, email_service, load_active_smtp
from app.services.storage import storage_service

router = APIRouter(prefix="/emails", tags=["Email center"])

DOCX_MIME = "application/vnd.openxmlformats-officedocument.wordprocessingml.document"


async def _load_attachments(db: AsyncSession, document_ids: list[str]) -> list[Attachment]:
    attachments: list[Attachment] = []
    for doc_id in document_ids or []:
        document = await db.get(Document, doc_id)
        if not document:
            continue
        try:
            data = await storage_service.read(document.storage_path)
        except Exception:
            continue
        mime = "application/pdf" if document.document_type == "pdf" else DOCX_MIME
        attachments.append((document.name, data, mime))
    return attachments


def email_context(candidate: Candidate) -> dict[str, object]:
    return {
        "name": candidate.name,
        "candidate_id": candidate.candidate_id,
        "email": candidate.email,
        "mentor": candidate.mentor,
        "joining_date": candidate.joining_date,
        "end_date": candidate.end_date,
    }


async def deliver_email(db: AsyncSession, email: Email) -> None:
    try:
        smtp = await load_active_smtp(db)
        attachments = await _load_attachments(db, email.attachment_document_ids or [])
        result = await email_service.send(
            to=email.recipient,
            subject=email.subject,
            html=email.body_html,
            smtp=smtp,
            attachments=attachments,
        )
        email.provider_id = result.provider_id
        email.status = EmailStatus.sent
        email.sent_at = datetime.now(timezone.utc)
        if result.simulated:
            email.error_message = "Simulated delivery: configure SMTP in Settings for live email"
    except Exception as exc:
        email.status = EmailStatus.failed
        email.error_message = str(exc)[:1000]


@router.post("/send", response_model=list[EmailRead], status_code=status.HTTP_201_CREATED)
async def send_emails(
    payload: EmailSendRequest,
    db: AsyncSession = Depends(get_db),
) -> list[Email]:
    candidates = list(
        (await db.scalars(select(Candidate).where(Candidate.id.in_(payload.candidate_ids)))).all()
    )
    if len(candidates) != len(set(payload.candidate_ids)):
        raise HTTPException(status_code=404, detail="One or more candidates were not found")

    # Map the selected documents to their owning candidate so that, in a bulk
    # send, each recipient only receives the document(s) that belong to them.
    docs_by_candidate: dict[str, list[str]] = {}
    if payload.document_ids:
        selected_docs = list(
            (await db.scalars(select(Document).where(Document.id.in_(payload.document_ids)))).all()
        )
        for document in selected_docs:
            docs_by_candidate.setdefault(document.candidate_id, []).append(document.id)

    emails: list[Email] = []
    now = datetime.now(timezone.utc)
    should_schedule = bool(payload.scheduled_at and payload.scheduled_at > now)
    for candidate in candidates:
        context = email_context(candidate)
        email = Email(
            candidate_id=candidate.id,
            recipient=candidate.email,
            subject=replace_placeholders(payload.subject, context),
            body_html=replace_placeholders(payload.body_html, context, html=True),
            template_name=payload.template_name,
            scheduled_at=payload.scheduled_at,
            attachment_document_ids=docs_by_candidate.get(candidate.id, []),
            status=EmailStatus.scheduled if should_schedule else EmailStatus.draft,
        )
        db.add(email)
        await db.flush()
        if not should_schedule:
            await deliver_email(db, email)
        await log_activity(
            db,
            action="email_scheduled" if should_schedule else "email_sent",
            entity_type="email",
            entity_id=email.id,
            description=(
                f"Scheduled email to {candidate.name}"
                if should_schedule
                else f"Sent email to {candidate.name}"
            ),
            metadata={"candidate_id": candidate.id, "status": email.status.value},
        )
        emails.append(email)
    await db.commit()
    for email in emails:
        await db.refresh(email)
    return emails


@router.post("/process-scheduled", response_model=MessageResponse)
async def process_scheduled_emails(db: AsyncSession = Depends(get_db)) -> MessageResponse:
    due_emails = list(
        (
            await db.scalars(
                select(Email).where(
                    Email.status == EmailStatus.scheduled,
                    Email.scheduled_at <= datetime.now(timezone.utc),
                )
            )
        ).all()
    )
    for email in due_emails:
        await deliver_email(db, email)
        await log_activity(
            db,
            action="scheduled_email_processed",
            entity_type="email",
            entity_id=email.id,
            description=f"Processed scheduled email to {email.recipient}",
        )
    await db.commit()
    return MessageResponse(message=f"Processed {len(due_emails)} scheduled emails")


@router.get("", response_model=list[EmailRead])
async def list_emails(
    candidate_id: str | None = None,
    email_status: EmailStatus | None = None,
    db: AsyncSession = Depends(get_db),
) -> list[Email]:
    statement = select(Email).order_by(Email.created_at.desc())
    if candidate_id:
        statement = statement.where(Email.candidate_id == candidate_id)
    if email_status:
        statement = statement.where(Email.status == email_status)
    return list((await db.scalars(statement)).all())


@router.post("/webhook/resend", response_model=MessageResponse)
async def resend_webhook(
    request: Request, db: AsyncSession = Depends(get_db)
) -> MessageResponse:
    payload: dict[str, Any] = await request.json()
    event_type = str(payload.get("type", ""))
    data = payload.get("data") or {}
    provider_id = data.get("email_id") or data.get("id")
    if not provider_id:
        raise HTTPException(status_code=400, detail="Missing email provider ID")
    email = await db.scalar(select(Email).where(Email.provider_id == provider_id))
    if not email:
        return MessageResponse(message="Event acknowledged")

    now = datetime.now(timezone.utc)
    if event_type == "email.delivered":
        email.status = EmailStatus.delivered
        email.delivered_at = now
    elif event_type == "email.opened":
        email.status = EmailStatus.opened
        email.opened_at = now
    elif event_type in {"email.bounced", "email.delivery_delayed", "email.failed"}:
        email.status = EmailStatus.failed
        email.error_message = event_type
    await db.commit()
    return MessageResponse(message="Event processed")

