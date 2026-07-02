from __future__ import annotations

from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.models import Branding


async def get_branding(db: AsyncSession) -> Branding | None:
    return await db.scalar(select(Branding).limit(1))


def branding_dict(branding: Branding | None) -> dict[str, Any]:
    """Resolve branding for document rendering, falling back to config defaults."""
    if branding is None:
        return {
            "company_name": settings.company_name,
            "tagline": settings.company_tagline,
            "address": settings.company_address,
            "email": settings.company_email,
            "phone": settings.company_phone,
            "website": settings.company_website,
            "letterhead_style": "modern",
            "accent_color": "#1d4ed8",
            "logo": None,
            "logo_mime": None,
            "logo_scale": 16,
            "body_font": "Helvetica",
        }
    return {
        "company_name": branding.company_name or settings.company_name,
        "tagline": branding.tagline or "",
        "address": branding.address or "",
        "email": branding.email or "",
        "phone": branding.phone or "",
        "website": branding.website or "",
        "letterhead_style": branding.letterhead_style or "modern",
        "accent_color": branding.accent_color or "#1d4ed8",
        "logo": branding.logo,
        "logo_mime": branding.logo_mime,
        "logo_scale": branding.logo_scale or 16,
        "body_font": branding.body_font or "Helvetica",
    }
