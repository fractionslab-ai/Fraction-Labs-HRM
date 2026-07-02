from __future__ import annotations

import asyncio
import base64
import smtplib
import ssl
from dataclasses import dataclass
from email.message import EmailMessage
from email.utils import formataddr

import httpx
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.models import SmtpSettings

# An attachment is (filename, content bytes, mime type).
Attachment = tuple[str, bytes, str]


@dataclass
class EmailResult:
    provider_id: str | None
    simulated: bool = False


async def load_active_smtp(db: AsyncSession) -> SmtpSettings | None:
    return await db.scalar(
        select(SmtpSettings).where(SmtpSettings.is_active.is_(True)).limit(1)
    )


def _send_via_smtp_sync(
    config: SmtpSettings,
    *,
    to: str,
    subject: str,
    html: str,
    attachments: list[Attachment] | None = None,
) -> str:
    message = EmailMessage()
    message["Subject"] = subject
    message["From"] = formataddr((config.from_name, config.from_email))
    message["To"] = to
    message.set_content("This email requires an HTML capable client.")
    message.add_alternative(html, subtype="html")

    for filename, data, mime in attachments or []:
        maintype, _, subtype = (mime or "application/octet-stream").partition("/")
        message.add_attachment(
            data, maintype=maintype or "application", subtype=subtype or "octet-stream",
            filename=filename,
        )

    username = (config.username or "").strip()
    password = (config.password or "").strip()
    # Gmail shows app passwords grouped as "abcd efgh ijkl mnop" but they must be
    # sent without spaces, or login fails with 535 BadCredentials.
    if "gmail" in (config.host or "").lower():
        password = password.replace(" ", "")

    if config.use_tls and config.port == 465:
        context = ssl.create_default_context()
        with smtplib.SMTP_SSL(config.host, config.port, timeout=30, context=context) as server:
            server.login(username, password)
            server.send_message(message)
    else:
        with smtplib.SMTP(config.host, config.port, timeout=30) as server:
            server.ehlo()
            if config.use_tls:
                server.starttls(context=ssl.create_default_context())
                server.ehlo()
            server.login(username, password)
            server.send_message(message)
    return f"smtp:{config.host}"


class EmailService:
    async def send(
        self,
        *,
        to: str,
        subject: str,
        html: str,
        smtp: SmtpSettings | None = None,
        attachments: list[Attachment] | None = None,
    ) -> EmailResult:
        # 1) Self-hosted SMTP (free: Gmail/Outlook/Zoho) takes priority when configured.
        if smtp is not None:
            provider_id = await asyncio.to_thread(
                _send_via_smtp_sync, smtp, to=to, subject=subject, html=html,
                attachments=attachments,
            )
            return EmailResult(provider_id=provider_id, simulated=False)

        # 2) Optional Resend fallback if an API key is present.
        if settings.resend_api_key:
            payload: dict = {
                "from": settings.resend_from_email,
                "to": [to],
                "subject": subject,
                "html": html,
            }
            if attachments:
                payload["attachments"] = [
                    {"filename": name, "content": base64.b64encode(data).decode()}
                    for name, data, _ in attachments
                ]
            headers = {
                "Authorization": f"Bearer {settings.resend_api_key}",
                "Content-Type": "application/json",
            }
            async with httpx.AsyncClient(timeout=30) as client:
                response = await client.post(
                    "https://api.resend.com/emails", headers=headers, json=payload
                )
                response.raise_for_status()
                data = response.json()
            return EmailResult(provider_id=data.get("id"), simulated=False)

        # 3) Nothing configured — simulate so the rest of the workflow still works.
        return EmailResult(provider_id=f"simulated:{to}", simulated=True)


email_service = EmailService()
