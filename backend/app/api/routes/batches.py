from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.models import Batch, Candidate
from app.schemas import BatchCreate, BatchRead, BatchUpdate, MessageResponse
from app.services.activity import log_activity

router = APIRouter(prefix="/batches", tags=["Batches"])


def batch_response(batch: Batch, candidate_count: int = 0) -> BatchRead:
    data = BatchRead.model_validate(batch)
    data.candidate_count = candidate_count
    return data


@router.post("", response_model=BatchRead, status_code=status.HTTP_201_CREATED)
async def create_batch(payload: BatchCreate, db: AsyncSession = Depends(get_db)) -> BatchRead:
    existing = await db.scalar(select(Batch).where(Batch.name == payload.name))
    if existing:
        raise HTTPException(status_code=409, detail="A batch with this name already exists")
    batch = Batch(**payload.model_dump())
    db.add(batch)
    await db.flush()
    await log_activity(
        db,
        action="batch_created",
        entity_type="batch",
        entity_id=batch.id,
        description=f"Created batch {batch.name}",
    )
    await db.commit()
    await db.refresh(batch)
    return batch_response(batch)


@router.get("", response_model=list[BatchRead])
async def list_batches(
    include_archived: bool = Query(False),
    db: AsyncSession = Depends(get_db),
) -> list[BatchRead]:
    statement = (
        select(Batch, func.count(Candidate.id))
        .outerjoin(Candidate, Candidate.batch_id == Batch.id)
        .group_by(Batch.id)
        .order_by(Batch.start_date.desc())
    )
    if not include_archived:
        statement = statement.where(Batch.is_archived.is_(False))
    rows = (await db.execute(statement)).all()
    return [batch_response(batch, count) for batch, count in rows]


@router.get("/{batch_id}", response_model=BatchRead)
async def get_batch(batch_id: str, db: AsyncSession = Depends(get_db)) -> BatchRead:
    row = (
        await db.execute(
            select(Batch, func.count(Candidate.id))
            .outerjoin(Candidate, Candidate.batch_id == Batch.id)
            .where(Batch.id == batch_id)
            .group_by(Batch.id)
        )
    ).first()
    if not row:
        raise HTTPException(status_code=404, detail="Batch not found")
    return batch_response(row[0], row[1])


@router.patch("/{batch_id}", response_model=BatchRead)
async def update_batch(
    batch_id: str, payload: BatchUpdate, db: AsyncSession = Depends(get_db)
) -> BatchRead:
    batch = await db.get(Batch, batch_id)
    if not batch:
        raise HTTPException(status_code=404, detail="Batch not found")
    values = payload.model_dump(exclude_unset=True)
    start_date = values.get("start_date", batch.start_date)
    end_date = values.get("end_date", batch.end_date)
    if end_date < start_date:
        raise HTTPException(status_code=422, detail="End date cannot be before start date")
    for field, value in values.items():
        setattr(batch, field, value)
    await log_activity(
        db,
        action="batch_updated",
        entity_type="batch",
        entity_id=batch.id,
        description=f"Updated batch {batch.name}",
    )
    await db.commit()
    await db.refresh(batch)
    count = await db.scalar(select(func.count(Candidate.id)).where(Candidate.batch_id == batch.id))
    return batch_response(batch, count or 0)


@router.post("/{batch_id}/archive", response_model=BatchRead)
async def archive_batch(batch_id: str, db: AsyncSession = Depends(get_db)) -> BatchRead:
    batch = await db.get(Batch, batch_id)
    if not batch:
        raise HTTPException(status_code=404, detail="Batch not found")
    batch.is_archived = True
    await log_activity(
        db,
        action="batch_archived",
        entity_type="batch",
        entity_id=batch.id,
        description=f"Archived batch {batch.name}",
    )
    await db.commit()
    await db.refresh(batch)
    count = await db.scalar(select(func.count(Candidate.id)).where(Candidate.batch_id == batch.id))
    return batch_response(batch, count or 0)


@router.delete("/{batch_id}", response_model=MessageResponse)
async def delete_batch(batch_id: str, db: AsyncSession = Depends(get_db)) -> MessageResponse:
    batch = await db.get(Batch, batch_id)
    if not batch:
        raise HTTPException(status_code=404, detail="Batch not found")
    count = await db.scalar(select(func.count(Candidate.id)).where(Candidate.batch_id == batch.id))
    if count:
        raise HTTPException(
            status_code=409,
            detail="Archive batches that contain candidates instead of deleting them",
        )
    name = batch.name
    await db.delete(batch)
    await log_activity(
        db,
        action="batch_deleted",
        entity_type="batch",
        entity_id=batch_id,
        description=f"Deleted batch {name}",
    )
    await db.commit()
    return MessageResponse(message="Batch deleted")

