from typing import Any

from sqlalchemy.ext.asyncio import AsyncSession

from app.models import ActivityLog


async def log_activity(
    db: AsyncSession,
    *,
    action: str,
    entity_type: str,
    description: str,
    entity_id: str | None = None,
    user_name: str = "System",
    metadata: dict[str, Any] | None = None,
) -> ActivityLog:
    activity = ActivityLog(
        action=action,
        entity_type=entity_type,
        entity_id=entity_id,
        user_name=user_name,
        description=description,
        metadata_json=metadata or {},
    )
    db.add(activity)
    return activity

