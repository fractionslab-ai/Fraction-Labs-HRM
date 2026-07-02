from fastapi import APIRouter, Depends, Query
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.models import ActivityLog
from app.schemas import ActivityRead

router = APIRouter(prefix="/activities", tags=["History"])


@router.get("", response_model=list[ActivityRead])
async def list_activities(
    entity_type: str | None = None,
    entity_id: str | None = None,
    limit: int = Query(100, ge=1, le=500),
    db: AsyncSession = Depends(get_db),
) -> list[ActivityLog]:
    statement = select(ActivityLog).order_by(ActivityLog.timestamp.desc()).limit(limit)
    if entity_type:
        statement = statement.where(ActivityLog.entity_type == entity_type)
    if entity_id:
        statement = statement.where(ActivityLog.entity_id == entity_id)
    return list((await db.scalars(statement)).all())

