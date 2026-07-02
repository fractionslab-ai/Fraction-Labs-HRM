from fastapi import APIRouter, Depends
from sqlalchemy import case, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.models import ActivityLog, Batch, Candidate, CandidateStatus, Document, Email, EmailStatus
from app.schemas import (
    ActivityRead,
    BatchSummary,
    DashboardResponse,
    DashboardStats,
)

router = APIRouter(prefix="/dashboard", tags=["Dashboard"])


@router.get("/stats", response_model=DashboardResponse)
async def dashboard_stats(db: AsyncSession = Depends(get_db)) -> DashboardResponse:
    candidate_counts = (
        await db.execute(
            select(
                func.count(Candidate.id),
                func.sum(case((Candidate.status == CandidateStatus.active, 1), else_=0)),
                func.sum(case((Candidate.status == CandidateStatus.completed, 1), else_=0)),
                func.sum(case((Candidate.status == CandidateStatus.offboarded, 1), else_=0)),
            )
        )
    ).one()
    email_count = await db.scalar(
        select(func.count(Email.id)).where(
            Email.status.in_(
                [EmailStatus.sent, EmailStatus.delivered, EmailStatus.opened]
            )
        )
    )
    document_count = await db.scalar(select(func.count(Document.id)))
    activities = list(
        (
            await db.scalars(
                select(ActivityLog).order_by(ActivityLog.timestamp.desc()).limit(8)
            )
        ).all()
    )
    batch_rows = (
        await db.execute(
            select(
                Batch,
                func.count(Candidate.id),
                func.sum(case((Candidate.status == CandidateStatus.active, 1), else_=0)),
                func.sum(case((Candidate.status == CandidateStatus.completed, 1), else_=0)),
            )
            .outerjoin(Candidate, Candidate.batch_id == Batch.id)
            .where(Batch.is_archived.is_(False))
            .group_by(Batch.id)
            .order_by(Batch.start_date.desc())
            .limit(5)
        )
    ).all()
    batch_summary = []
    for batch, total, active, completed in batch_rows:
        total = total or 0
        completed = completed or 0
        batch_summary.append(
            BatchSummary(
                id=batch.id,
                name=batch.name,
                mentor=batch.mentor,
                start_date=batch.start_date,
                end_date=batch.end_date,
                total_candidates=total,
                active_candidates=active or 0,
                progress=round((completed / total) * 100) if total else 0,
            )
        )
    return DashboardResponse(
        stats=DashboardStats(
            total_candidates=candidate_counts[0] or 0,
            active_candidates=candidate_counts[1] or 0,
            completed_candidates=candidate_counts[2] or 0,
            offboarded_candidates=candidate_counts[3] or 0,
            emails_sent=email_count or 0,
            documents_generated=document_count or 0,
        ),
        recent_activity=[ActivityRead.model_validate(item) for item in activities],
        batch_summary=batch_summary,
    )
