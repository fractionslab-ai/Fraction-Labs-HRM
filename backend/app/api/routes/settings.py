from __future__ import annotations

from fastapi import APIRouter, Depends, File, Form, HTTPException, Response, UploadFile
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.auth import AuthUser, require_roles
from app.core.database import get_db
from app.models import Branding, SmtpSettings, UserRole
from app.schemas import (
    BrandingRead,
    BrandingUpdate,
    MessageResponse,
    SmtpSettingsRead,
    SmtpSettingsUpdate,
    SmtpTestRequest,
)
from app.services.activity import log_activity
from app.services.branding import branding_dict, get_branding
from app.services.documents import render_pdf
from app.services.email import email_service

router = APIRouter(prefix="/settings", tags=["Settings"])

ALLOWED_LOGO_MIME = {"image/png", "image/jpeg", "image/jpg", "image/gif", "image/webp"}

# Convenience presets for the free SMTP providers the spec targets.
PROVIDER_PRESETS = {
    "gmail": {"host": "smtp.gmail.com", "port": 587},
    "outlook": {"host": "smtp-mail.outlook.com", "port": 587},
    "zoho": {"host": "smtp.zoho.com", "port": 587},
}


async def _get_smtp(db: AsyncSession) -> SmtpSettings | None:
    return await db.scalar(select(SmtpSettings).limit(1))


@router.get("/smtp", response_model=SmtpSettingsRead | None)
async def get_smtp_settings(
    _: AuthUser = Depends(require_roles(UserRole.admin)),
    db: AsyncSession = Depends(get_db),
) -> SmtpSettings | None:
    return await _get_smtp(db)


@router.put("/smtp", response_model=SmtpSettingsRead)
async def update_smtp_settings(
    payload: SmtpSettingsUpdate,
    current: AuthUser = Depends(require_roles(UserRole.admin)),
    db: AsyncSession = Depends(get_db),
) -> SmtpSettings:
    config = await _get_smtp(db)
    values = payload.model_dump()
    password = values.pop("password", None)

    if config is None:
        if not password:
            raise HTTPException(status_code=422, detail="Password is required for a new SMTP setup")
        config = SmtpSettings(**values, password=password)
        db.add(config)
    else:
        for field, value in values.items():
            setattr(config, field, value)
        if password:
            config.password = password

    await log_activity(
        db,
        action="smtp_settings_updated",
        entity_type="settings",
        entity_id=config.id,
        user_name=current.name,
        description=f"Updated SMTP settings ({config.provider})",
    )
    await db.commit()
    await db.refresh(config)
    return config


@router.post("/smtp/test", response_model=MessageResponse)
async def test_smtp_settings(
    payload: SmtpTestRequest,
    _: AuthUser = Depends(require_roles(UserRole.admin)),
    db: AsyncSession = Depends(get_db),
) -> MessageResponse:
    config = await _get_smtp(db)
    if config is None:
        raise HTTPException(status_code=400, detail="Save SMTP settings before sending a test")
    try:
        await email_service.send(
            to=payload.to,
            subject="Fraction Labs HRM — SMTP test",
            html=(
                "<p>This is a test email from your Fraction Labs HRM.</p>"
                "<p>If you received it, outbound email is configured correctly.</p>"
            ),
            smtp=config,
        )
    except Exception as exc:  # surface the SMTP error to the admin
        raise HTTPException(status_code=502, detail=f"SMTP test failed: {exc}") from exc
    return MessageResponse(message=f"Test email sent to {payload.to}")


# ---------------------------------------------------------------------------
# Branding / letterhead
# ---------------------------------------------------------------------------

def _branding_read(branding: Branding) -> BrandingRead:
    return BrandingRead(
        id=branding.id,
        company_name=branding.company_name,
        tagline=branding.tagline,
        address=branding.address,
        email=branding.email,
        phone=branding.phone,
        website=branding.website,
        letterhead_style=branding.letterhead_style,
        accent_color=branding.accent_color,
        has_logo=branding.logo is not None,
        updated_at=branding.updated_at,
    )


@router.get("/branding", response_model=BrandingRead | None)
async def get_branding_settings(
    _: AuthUser = Depends(require_roles(UserRole.admin)),
    db: AsyncSession = Depends(get_db),
) -> BrandingRead | None:
    branding = await get_branding(db)
    return _branding_read(branding) if branding else None


@router.put("/branding", response_model=BrandingRead)
async def update_branding_settings(
    payload: BrandingUpdate,
    current: AuthUser = Depends(require_roles(UserRole.admin)),
    db: AsyncSession = Depends(get_db),
) -> BrandingRead:
    branding = await get_branding(db)
    values = payload.model_dump()
    if branding is None:
        branding = Branding(**values)
        db.add(branding)
    else:
        for field, value in values.items():
            setattr(branding, field, value)
    await log_activity(
        db,
        action="branding_updated",
        entity_type="settings",
        entity_id=branding.id,
        user_name=current.name,
        description="Updated company branding / letterhead",
    )
    await db.commit()
    await db.refresh(branding)
    return _branding_read(branding)


@router.post("/branding/logo", response_model=BrandingRead)
async def upload_branding_logo(
    file: UploadFile = File(...),
    current: AuthUser = Depends(require_roles(UserRole.admin)),
    db: AsyncSession = Depends(get_db),
) -> BrandingRead:
    mime = (file.content_type or "").lower()
    if mime not in ALLOWED_LOGO_MIME:
        raise HTTPException(status_code=415, detail="Logo must be a PNG, JPG, GIF, or WEBP image")
    content = await file.read(5 * 1024 * 1024 + 1)
    if len(content) > 5 * 1024 * 1024:
        raise HTTPException(status_code=413, detail="Logo must be 5 MB or smaller")

    branding = await get_branding(db)
    if branding is None:
        branding = Branding(logo=content, logo_mime=mime)
        db.add(branding)
    else:
        branding.logo = content
        branding.logo_mime = mime
    await db.commit()
    await db.refresh(branding)
    return _branding_read(branding)


@router.delete("/branding/logo", response_model=BrandingRead)
async def delete_branding_logo(
    _: AuthUser = Depends(require_roles(UserRole.admin)),
    db: AsyncSession = Depends(get_db),
) -> BrandingRead:
    branding = await get_branding(db)
    if branding is None:
        raise HTTPException(status_code=404, detail="No branding configured")
    branding.logo = None
    branding.logo_mime = None
    await db.commit()
    await db.refresh(branding)
    return _branding_read(branding)


@router.get("/branding/logo")
async def get_branding_logo(
    _: AuthUser = Depends(require_roles(UserRole.admin)),
    db: AsyncSession = Depends(get_db),
) -> Response:
    branding = await get_branding(db)
    if branding is None or not branding.logo:
        raise HTTPException(status_code=404, detail="No logo uploaded")
    return Response(content=branding.logo, media_type=branding.logo_mime or "image/png")


@router.get("/branding/preview")
async def preview_letterhead(
    _: AuthUser = Depends(require_roles(UserRole.admin)),
    db: AsyncSession = Depends(get_db),
) -> Response:
    branding = branding_dict(await get_branding(db))
    sample_body = (
        "Dear {{name}},\n\n"
        "This is a preview of your company letterhead. When you generate a document, "
        "the selected template content appears here with candidate details merged in "
        "automatically.\n\n"
        "Candidate ID: {{candidate_id}}\n"
        "Mentor: {{mentor}}\n\n"
        "Warm regards,\n"
        f"{branding['company_name']} HR Team"
    )
    context = {
        "name": "Asha Rao",
        "candidate_id": "FL-2026-001",
        "mentor": "Priya Singh",
    }
    pdf = render_pdf(sample_body, context, branding)
    return Response(
        content=pdf,
        media_type="application/pdf",
        headers={"Content-Disposition": 'inline; filename="letterhead-preview.pdf"'},
    )
