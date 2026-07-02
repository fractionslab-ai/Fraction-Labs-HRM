from __future__ import annotations

import re
from datetime import date

import httpx
from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.database import get_db
from app.models import Batch, Candidate, CandidateStatus, ImportJob, new_id
from app.schemas import ImportApproveRequest, ImportApproveResponse, ImportValidation
from app.services.activity import log_activity
from app.services.imports import EMAIL_RE, _date_value, parse_candidate_file, prepare_candidate_rows

router = APIRouter(prefix="/imports", tags=["Candidate import"])


def _coerce_date(value: object) -> date | None:
    text = str(value).strip() if value is not None else ""
    if not text:
        return None
    try:
        return date.fromisoformat(text)
    except ValueError:
        try:
            return _date_value(text)
        except Exception:
            return None


def _coerce_row(raw: dict) -> dict | None:
    """Turn a (possibly user-edited) import row into Candidate kwargs.

    Returns None when the row has no name and no valid email — nothing to
    identify the person by. Missing optional fields are stored as NULL; a blank
    candidate_id is auto-generated.
    """
    name = str(raw.get("name") or "").strip()
    email = str(raw.get("email") or "").strip().lower()
    email_ok = bool(email) and bool(EMAIL_RE.match(email))
    if not name and not email_ok:
        return None

    candidate_id = str(raw.get("candidate_id") or "").strip() or f"IMP-{new_id()[:8].upper()}"
    status_value = str(raw.get("status") or "pending").strip().lower()
    try:
        status = CandidateStatus(status_value)
    except ValueError:
        status = CandidateStatus.pending

    def _opt(key: str) -> str | None:
        value = str(raw.get(key) or "").strip()
        return value or None

    return {
        "candidate_id": candidate_id,
        "name": name or None,
        "email": email if email_ok else None,
        "mentor": _opt("mentor"),
        "joining_date": _coerce_date(raw.get("joining_date")),
        "end_date": _coerce_date(raw.get("end_date")),
        "status": status,
        "phone": _opt("phone"),
        "college": _opt("college"),
        "department": _opt("department"),
    }


def import_response(job: ImportJob) -> ImportValidation:
    return ImportValidation(
        job_id=job.id,
        filename=job.filename,
        source_type=job.source_type,
        total_records=job.total_records,
        valid_records=job.valid_records,
        invalid_records=job.invalid_records,
        rows=job.rows_json,
        errors=job.errors_json,
    )


async def create_import_job(
    *,
    db: AsyncSession,
    filename: str,
    source_type: str,
    content: bytes,
) -> ImportJob:
    try:
        records = parse_candidate_file(filename, content)
        importable, skipped = prepare_candidate_rows(records)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    job = ImportJob(
        filename=filename,
        source_type=source_type,
        total_records=len(records),
        valid_records=len(importable),
        invalid_records=len(skipped),
        rows_json=importable,
        errors_json=skipped,
        status="validated",
    )
    db.add(job)
    await db.flush()
    await log_activity(
        db,
        action="candidate_file_validated",
        entity_type="import",
        entity_id=job.id,
        description=(
            f"Validated {filename}: {len(importable)} importable, {len(skipped)} skipped"
        ),
    )
    await db.commit()
    await db.refresh(job)
    return job


@router.post("/upload", response_model=ImportValidation, status_code=status.HTTP_201_CREATED)
async def upload_candidate_file(
    file: UploadFile = File(...),
    db: AsyncSession = Depends(get_db),
) -> ImportValidation:
    filename = file.filename or "candidate-import.csv"
    extension = filename.lower().rsplit(".", 1)[-1]
    if extension not in {"csv", "xlsx", "xls", "pdf"}:
        raise HTTPException(status_code=415, detail="Supported formats: CSV, XLSX, XLS, PDF")
    content = await file.read(settings.max_upload_size_mb * 1024 * 1024 + 1)
    if len(content) > settings.max_upload_size_mb * 1024 * 1024:
        raise HTTPException(
            status_code=413,
            detail=f"File exceeds the {settings.max_upload_size_mb} MB upload limit",
        )
    job = await create_import_job(
        db=db, filename=filename, source_type=extension, content=content
    )
    return import_response(job)


@router.post("/google-drive", response_model=ImportValidation)
async def import_from_google_drive(
    url: str = Form(...),
    filename: str = Form("google-drive-import.csv"),
    db: AsyncSession = Depends(get_db),
) -> ImportValidation:
    file_id_match = re.search(r"/d/([a-zA-Z0-9_-]+)", url) or re.search(
        r"[?&]id=([a-zA-Z0-9_-]+)", url
    )
    download_url = (
        f"https://drive.google.com/uc?export=download&id={file_id_match.group(1)}"
        if file_id_match
        else url
    )
    try:
        async with httpx.AsyncClient(timeout=45, follow_redirects=True) as client:
            response = await client.get(download_url)
            response.raise_for_status()
    except httpx.HTTPError as exc:
        raise HTTPException(status_code=422, detail="Unable to download the Drive file") from exc
    job = await create_import_job(
        db=db,
        filename=filename,
        source_type="google_drive",
        content=response.content,
    )
    return import_response(job)


@router.get("/{job_id}", response_model=ImportValidation)
async def get_import_job(job_id: str, db: AsyncSession = Depends(get_db)) -> ImportValidation:
    job = await db.get(ImportJob, job_id)
    if not job:
        raise HTTPException(status_code=404, detail="Import job not found")
    return import_response(job)


@router.post("/{job_id}/approve", response_model=ImportApproveResponse)
async def approve_import(
    job_id: str,
    payload: ImportApproveRequest,
    db: AsyncSession = Depends(get_db),
) -> ImportApproveResponse:
    job = await db.get(ImportJob, job_id)
    if not job:
        raise HTTPException(status_code=404, detail="Import job not found")
    if job.status == "imported":
        raise HTTPException(status_code=409, detail="This import has already been approved")
    if payload.batch_id and not await db.get(Batch, payload.batch_id):
        raise HTTPException(status_code=404, detail="Batch not found")

    # Prefer client-edited rows (the preview lets users fill in missing fields).
    source_rows = payload.rows if payload.rows is not None else job.rows_json

    imported = 0
    skipped = 0
    for raw in source_rows:
        candidate = _coerce_row(raw)
        if candidate is None:
            skipped += 1
            continue

        duplicate = None
        if candidate["email"]:
            duplicate = await db.scalar(
                select(Candidate).where(Candidate.email == candidate["email"])
            )
        if duplicate is None and candidate["candidate_id"]:
            duplicate = await db.scalar(
                select(Candidate).where(Candidate.candidate_id == candidate["candidate_id"])
            )
        if duplicate:
            if payload.skip_duplicates:
                skipped += 1
                continue
            raise HTTPException(
                status_code=409,
                detail=f"Duplicate candidate {candidate['candidate_id']}",
            )

        db.add(Candidate(batch_id=payload.batch_id, **candidate))
        imported += 1

    job.status = "imported"
    job.imported_count = imported
    await log_activity(
        db,
        action="candidates_imported",
        entity_type="import",
        entity_id=job.id,
        description=f"Imported {imported} candidates from {job.filename}",
        metadata={"skipped": skipped, "batch_id": payload.batch_id},
    )
    await db.commit()
    return ImportApproveResponse(
        imported_count=imported,
        skipped_count=skipped,
        message=f"Imported {imported} candidates successfully",
    )

