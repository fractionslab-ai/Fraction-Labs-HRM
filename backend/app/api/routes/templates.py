from __future__ import annotations

import re

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.database import get_db
from app.models import Template, TemplateCategory
from app.schemas import MessageResponse, TemplateCreate, TemplateRead, TemplateUpdate
from app.services.activity import log_activity
from app.services.documents import extract_docx_text, extract_placeholders, html_to_text
from app.services.storage import storage_service

router = APIRouter(prefix="/templates", tags=["Templates"])


@router.post("", response_model=TemplateRead, status_code=status.HTTP_201_CREATED)
async def create_template(
    payload: TemplateCreate, db: AsyncSession = Depends(get_db)
) -> Template:
    data = payload.model_dump()
    if data.get("body_html"):
        data["body_text"] = data.get("body_text") or html_to_text(data["body_html"])
    template = Template(
        **data,
        placeholders=extract_placeholders(data.get("body_text") or ""),
    )
    db.add(template)
    await db.flush()
    await log_activity(
        db,
        action="template_created",
        entity_type="template",
        entity_id=template.id,
        description=f"Created template {template.name}",
    )
    await db.commit()
    await db.refresh(template)
    return template


@router.post("/upload", response_model=TemplateRead, status_code=status.HTTP_201_CREATED)
async def upload_template(
    name: str = Form(...),
    category: TemplateCategory = Form(...),
    description: str | None = Form(None),
    file: UploadFile = File(...),
    db: AsyncSession = Depends(get_db),
) -> Template:
    filename = file.filename or "template.docx"
    if not filename.lower().endswith(".docx"):
        raise HTTPException(status_code=415, detail="Template files must use DOCX format")
    content = await file.read(settings.max_upload_size_mb * 1024 * 1024 + 1)
    if len(content) > settings.max_upload_size_mb * 1024 * 1024:
        raise HTTPException(status_code=413, detail="Template file is too large")
    try:
        body_text = extract_docx_text(content)
    except Exception as exc:
        raise HTTPException(status_code=422, detail="Unable to read DOCX template") from exc

    safe_name = re.sub(r"[^a-zA-Z0-9_.-]+", "-", filename)
    template = Template(
        name=name,
        category=category,
        description=description,
        original_filename=filename,
        content=content,
        body_text=body_text,
        placeholders=extract_placeholders(body_text),
    )
    db.add(template)
    await db.flush()
    storage_path = f"templates/{template.id}/{safe_name}"
    await storage_service.upload(
        storage_path,
        content,
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    )
    template.storage_path = storage_path
    await log_activity(
        db,
        action="template_uploaded",
        entity_type="template",
        entity_id=template.id,
        description=f"Uploaded DOCX template {template.name}",
    )
    await db.commit()
    await db.refresh(template)
    return template


@router.get("", response_model=list[TemplateRead])
async def list_templates(
    include_inactive: bool = False, db: AsyncSession = Depends(get_db)
) -> list[Template]:
    statement = select(Template).order_by(Template.category, Template.name)
    if not include_inactive:
        statement = statement.where(Template.is_active.is_(True))
    return list((await db.scalars(statement)).all())


@router.get("/{template_id}", response_model=TemplateRead)
async def get_template(template_id: str, db: AsyncSession = Depends(get_db)) -> Template:
    template = await db.get(Template, template_id)
    if not template:
        raise HTTPException(status_code=404, detail="Template not found")
    return template


@router.patch("/{template_id}", response_model=TemplateRead)
async def update_template(
    template_id: str,
    payload: TemplateUpdate,
    db: AsyncSession = Depends(get_db),
) -> Template:
    template = await db.get(Template, template_id)
    if not template:
        raise HTTPException(status_code=404, detail="Template not found")
    values = payload.model_dump(exclude_unset=True)
    if values.get("body_html") and "body_text" not in values:
        values["body_text"] = html_to_text(values["body_html"])
    for field, value in values.items():
        setattr(template, field, value)
    if "body_text" in values or "body_html" in values:
        template.placeholders = extract_placeholders(template.body_text or "")
    await log_activity(
        db,
        action="template_updated",
        entity_type="template",
        entity_id=template.id,
        description=f"Updated template {template.name}",
    )
    await db.commit()
    await db.refresh(template)
    return template


@router.delete("/{template_id}", response_model=MessageResponse)
async def delete_template(
    template_id: str, db: AsyncSession = Depends(get_db)
) -> MessageResponse:
    template = await db.get(Template, template_id)
    if not template:
        raise HTTPException(status_code=404, detail="Template not found")
    template.is_active = False
    await log_activity(
        db,
        action="template_archived",
        entity_type="template",
        entity_id=template.id,
        description=f"Archived template {template.name}",
    )
    await db.commit()
    return MessageResponse(message="Template archived")

