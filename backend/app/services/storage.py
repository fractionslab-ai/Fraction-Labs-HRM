from __future__ import annotations

import mimetypes
from pathlib import Path

import httpx

from app.core.config import settings


class StorageService:
    def __init__(self) -> None:
        self.local_root = settings.local_storage_path.resolve()
        self.local_root.mkdir(parents=True, exist_ok=True)

    @property
    def supabase_enabled(self) -> bool:
        return bool(settings.supabase_url and settings.supabase_service_role_key)

    async def upload(self, path: str, content: bytes, content_type: str | None = None) -> str:
        clean_path = path.strip("/")
        content_type = content_type or mimetypes.guess_type(clean_path)[0] or "application/octet-stream"
        if self.supabase_enabled:
            endpoint = (
                f"{settings.supabase_url}/storage/v1/object/"
                f"{settings.supabase_storage_bucket}/{clean_path}"
            )
            headers = {
                "Authorization": f"Bearer {settings.supabase_service_role_key}",
                "apikey": settings.supabase_service_role_key or "",
                "Content-Type": content_type,
                "x-upsert": "true",
            }
            async with httpx.AsyncClient(timeout=30) as client:
                response = await client.post(endpoint, headers=headers, content=content)
                response.raise_for_status()
            return clean_path

        target = (self.local_root / clean_path).resolve()
        if self.local_root not in target.parents and target != self.local_root:
            raise ValueError("Invalid storage path")
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(content)
        return clean_path

    async def read(self, path: str) -> bytes:
        clean_path = path.strip("/")
        if self.supabase_enabled:
            async with httpx.AsyncClient(timeout=30) as client:
                response = await client.get(self.public_url(clean_path))
                response.raise_for_status()
                return response.content
        target = (self.local_root / clean_path).resolve()
        if self.local_root not in target.parents and target != self.local_root:
            raise ValueError("Invalid storage path")
        return target.read_bytes()

    def public_url(self, path: str) -> str:
        clean_path = path.strip("/")
        if self.supabase_enabled:
            return (
                f"{settings.supabase_url}/storage/v1/object/public/"
                f"{settings.supabase_storage_bucket}/{clean_path}"
            )
        return f"/storage/{clean_path}"

    async def delete(self, path: str) -> None:
        clean_path = path.strip("/")
        if self.supabase_enabled:
            endpoint = (
                f"{settings.supabase_url}/storage/v1/object/"
                f"{settings.supabase_storage_bucket}"
            )
            headers = {
                "Authorization": f"Bearer {settings.supabase_service_role_key}",
                "apikey": settings.supabase_service_role_key or "",
            }
            async with httpx.AsyncClient(timeout=30) as client:
                response = await client.request(
                    "DELETE", endpoint, headers=headers, json={"prefixes": [clean_path]}
                )
                response.raise_for_status()
            return

        target = (self.local_root / clean_path).resolve()
        if self.local_root in target.parents and target.exists():
            target.unlink()


storage_service = StorageService()

