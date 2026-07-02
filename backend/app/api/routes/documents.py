from __future__ import annotations

import re

from fastapi import APIRouter, Depends, HTTPException, Response, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.core.database import get_db
from app.models import Candidate, Document, Template
from app.schemas import (
    BulkDeleteRequest,
    DocumentGenerateRequest,
    DocumentRead,
    MessageResponse,
)
from app.services.activity import log_activity
from app.services.branding import branding_dict, get_branding
from app.services.documents import render_docx, render_pdf
from app.services.storage import storage_service

router = APIRouter(prefix="/documents", tags=["Documents"])

DOCX_MIME = "application/vnd.openxmlformats-officedocument.wordprocessingml.document"


def candidate_context(candidate: Candidate) -> dict[str, object]:
    return {
        "name": candidate.name,
        "candidate_id": candidate.candidate_id,
        "email": candidate.email,
        "mentor": candidate.mentor,
        "joining_date": candidate.joining_date,
        "end_date": candidate.end_date,
        "status": candidate.status.value,
    }


@router.post("/generate", response_model=list[DocumentRead], status_code=status.HTTP_201_CREATED)
async def generate_documents(
    payload: DocumentGenerateRequest,
    db: AsyncSession = Depends(get_db),
) -> list[Document]:
    template = await db.get(Template, payload.template_id)
    if not template or not template.is_active:
        raise HTTPException(status_code=404, detail="Active template not found")
    candidates = list(
        (
            await db.scalars(
                select(Candidate).where(Candidate.id.in_(payload.candidate_ids))
            )
        ).all()
    )
    if len(candidates) != len(set(payload.candidate_ids)):
        raise HTTPException(status_code=404, detail="One or more candidates were not found")

    branding = branding_dict(await get_branding(db))

    generated: list[Document] = []
    for candidate in candidates:
        context = candidate_context(candidate)
        if payload.output_format == "docx":
            content = render_docx(
                template.content, template.body_text, context, branding, template.body_html
            )
            content_type = DOCX_MIME
        else:
            content = render_pdf(
                template.body_text or template.name, context, branding, template.body_html
            )
            content_type = "application/pdf"
        safe_template = re.sub(r"[^a-zA-Z0-9_-]+", "-", template.name).strip("-").lower()
        filename = f"{candidate.candidate_id}-{safe_template}.{payload.output_format}"
        storage_path = f"documents/{candidate.id}/{filename}"
        await storage_service.upload(storage_path, content, content_type)
        document = Document(
            candidate_id=candidate.id,
            template_id=template.id,
            name=filename,
            document_type=payload.output_format,
            storage_path=storage_path,
            public_url=storage_service.public_url(storage_path),
            metadata_json={"template": template.name, "candidate": candidate.name},
        )
        db.add(document)
        generated.append(document)
        await log_activity(
            db,
            action="document_generated",
            entity_type="document",
            entity_id=document.id,
            description=f"Generated {template.name} for {candidate.name}",
            metadata={"candidate_id": candidate.id, "template_id": template.id},
        )
    await db.commit()
    for document in generated:
        await db.refresh(document)
    return generated


@router.get("", response_model=list[DocumentRead])
async def list_documents(
    candidate_id: str | None = None, db: AsyncSession = Depends(get_db)
) -> list[Document]:
    statement = select(Document).order_by(Document.created_at.desc())
    if candidate_id:
        statement = statement.where(Document.candidate_id == candidate_id)
    return list((await db.scalars(statement)).all())


@router.get("/{document_id}/file")
async def get_document_file(document_id: str, db: AsyncSession = Depends(get_db)) -> Response:
    document = await db.get(Document, document_id)
    if not document:
        raise HTTPException(status_code=404, detail="Document not found")
    try:
        content = await storage_service.read(document.storage_path)
    except Exception as exc:
        raise HTTPException(status_code=404, detail="Document file is unavailable") from exc
    media_type = "application/pdf" if document.document_type == "pdf" else DOCX_MIME
    return Response(
        content=content,
        media_type=media_type,
        headers={"Content-Disposition": f'inline; filename="{document.name}"'},
    )


@router.post("/bulk-delete", response_model=MessageResponse)
async def bulk_delete_documents(
    payload: BulkDeleteRequest, db: AsyncSession = Depends(get_db)
) -> MessageResponse:
    statement = select(Document)
    if not payload.all:
        if not payload.ids:
            raise HTTPException(status_code=422, detail="Provide document ids or set all=true")
        statement = statement.where(Document.id.in_(payload.ids))
    documents = list((await db.scalars(statement)).all())
    for document in documents:
        try:
            await storage_service.delete(document.storage_path)
        except Exception:
            pass
        await db.delete(document)
    await log_activity(
        db,
        action="documents_deleted",
        entity_type="document",
        description=f"Deleted {len(documents)} document(s)",
        metadata={"count": len(documents)},
    )
    await db.commit()
    return MessageResponse(message=f"Deleted {len(documents)} document(s)")


@router.delete("/{document_id}", response_model=MessageResponse)
async def delete_document(
    document_id: str, db: AsyncSession = Depends(get_db)
) -> MessageResponse:
    document = await db.scalar(
        select(Document)
        .where(Document.id == document_id)
        .options(selectinload(Document.candidate))
    )
    if not document:
        raise HTTPException(status_code=404, detail="Document not found")
    await storage_service.delete(document.storage_path)
    await db.delete(document)
    await log_activity(
        db,
        action="document_deleted",
        entity_type="document",
        entity_id=document_id,
        description=f"Deleted document {document.name}",
    )
    await db.commit()
    return MessageResponse(message="Document deleted")
