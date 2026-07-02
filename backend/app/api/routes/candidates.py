import math

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.core.database import get_db
from app.models import Candidate, CandidateStatus
from app.schemas import (
    BulkDeleteRequest,
    CandidateCreate,
    CandidateDetail,
    CandidateRead,
    CandidateUpdate,
    MessageResponse,
    PaginatedCandidates,
)
from app.services.activity import log_activity

router = APIRouter(prefix="/candidates", tags=["Candidates"])


@router.post("", response_model=CandidateRead, status_code=status.HTTP_201_CREATED)
async def create_candidate(
    payload: CandidateCreate, db: AsyncSession = Depends(get_db)
) -> Candidate:
    duplicate = await db.scalar(
        select(Candidate).where(
            or_(Candidate.candidate_id == payload.candidate_id, Candidate.email == payload.email)
        )
    )
    if duplicate:
        raise HTTPException(status_code=409, detail="Candidate ID or email already exists")
    candidate = Candidate(**payload.model_dump())
    db.add(candidate)
    await db.flush()
    await log_activity(
        db,
        action="candidate_created",
        entity_type="candidate",
        entity_id=candidate.id,
        description=f"Created candidate {candidate.name}",
    )
    await db.commit()
    await db.refresh(candidate)
    return candidate


@router.post("/bulk-delete", response_model=MessageResponse)
async def bulk_delete_candidates(
    payload: BulkDeleteRequest, db: AsyncSession = Depends(get_db)
) -> MessageResponse:
    if payload.all:
        # Delete everything matching the active filters (clear the list).
        statement = select(Candidate)
        filters = []
        if payload.search:
            pattern = f"%{payload.search.strip()}%"
            filters.append(
                or_(
                    Candidate.name.ilike(pattern),
                    Candidate.email.ilike(pattern),
                    Candidate.candidate_id.ilike(pattern),
                    Candidate.mentor.ilike(pattern),
                )
            )
        if payload.status:
            filters.append(Candidate.status == payload.status)
        if filters:
            statement = statement.where(*filters)
    elif payload.ids:
        statement = select(Candidate).where(Candidate.id.in_(payload.ids))
    else:
        raise HTTPException(status_code=422, detail="Provide candidate ids or set all=true")

    candidates = list((await db.scalars(statement)).all())
    for candidate in candidates:
        await db.delete(candidate)
    await log_activity(
        db,
        action="candidates_deleted",
        entity_type="candidate",
        description=f"Deleted {len(candidates)} candidate(s)",
        metadata={"count": len(candidates)},
    )
    await db.commit()
    return MessageResponse(message=f"Deleted {len(candidates)} candidate(s)")


@router.get("", response_model=PaginatedCandidates)
async def list_candidates(
    search: str | None = None,
    candidate_status: CandidateStatus | None = Query(None, alias="status"),
    batch_id: str | None = None,
    page: int = Query(1, ge=1),
    page_size: int = Query(20, ge=1, le=100),
    db: AsyncSession = Depends(get_db),
) -> PaginatedCandidates:
    filters = []
    if search:
        pattern = f"%{search.strip()}%"
        filters.append(
            or_(
                Candidate.name.ilike(pattern),
                Candidate.email.ilike(pattern),
                Candidate.candidate_id.ilike(pattern),
                Candidate.mentor.ilike(pattern),
            )
        )
    if candidate_status:
        filters.append(Candidate.status == candidate_status)
    if batch_id:
        filters.append(Candidate.batch_id == batch_id)

    statement = select(Candidate)
    count_statement = select(func.count(Candidate.id))
    if filters:
        statement = statement.where(*filters)
        count_statement = count_statement.where(*filters)

    total = await db.scalar(count_statement) or 0
    items = (
        (
            await db.execute(
                statement.order_by(Candidate.created_at.desc())
                .offset((page - 1) * page_size)
                .limit(page_size)
            )
        )
        .scalars()
        .all()
    )
    return PaginatedCandidates(
        items=[CandidateRead.model_validate(item) for item in items],
        total=total,
        page=page,
        page_size=page_size,
        pages=max(1, math.ceil(total / page_size)),
    )


@router.get("/{candidate_id}", response_model=CandidateDetail)
async def get_candidate(candidate_id: str, db: AsyncSession = Depends(get_db)) -> Candidate:
    candidate = await db.scalar(
        select(Candidate)
        .where(or_(Candidate.id == candidate_id, Candidate.candidate_id == candidate_id))
        .options(
            selectinload(Candidate.documents),
            selectinload(Candidate.emails),
            selectinload(Candidate.credential),
        )
    )
    if not candidate:
        raise HTTPException(status_code=404, detail="Candidate not found")
    return candidate


@router.patch("/{candidate_id}", response_model=CandidateRead)
async def update_candidate(
    candidate_id: str,
    payload: CandidateUpdate,
    db: AsyncSession = Depends(get_db),
) -> Candidate:
    candidate = await db.get(Candidate, candidate_id)
    if not candidate:
        raise HTTPException(status_code=404, detail="Candidate not found")
    values = payload.model_dump(exclude_unset=True)
    joining_date = values.get("joining_date", candidate.joining_date)
    end_date = values.get("end_date", candidate.end_date)
    if joining_date and end_date and end_date < joining_date:
        raise HTTPException(status_code=422, detail="End date cannot be before joining date")
    previous_status = candidate.status
    for field, value in values.items():
        setattr(candidate, field, value)
    await log_activity(
        db,
        action="candidate_updated",
        entity_type="candidate",
        entity_id=candidate.id,
        description=f"Updated candidate {candidate.name}",
        metadata={
            "status_from": previous_status.value,
            "status_to": candidate.status.value,
        }
        if previous_status != candidate.status
        else {},
    )
    await db.commit()
    await db.refresh(candidate)
    return candidate


@router.delete("/{candidate_id}", response_model=MessageResponse)
async def delete_candidate(
    candidate_id: str, db: AsyncSession = Depends(get_db)
) -> MessageResponse:
    candidate = await db.get(Candidate, candidate_id)
    if not candidate:
        raise HTTPException(status_code=404, detail="Candidate not found")
    name = candidate.name
    await db.delete(candidate)
    await log_activity(
        db,
        action="candidate_deleted",
        entity_type="candidate",
        entity_id=candidate_id,
        description=f"Deleted candidate {name}",
    )
    await db.commit()
    return MessageResponse(message="Candidate deleted")
