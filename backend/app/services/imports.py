from __future__ import annotations

import io
import re
from datetime import date, datetime
from typing import Any

import pandas as pd
from pypdf import PdfReader

# Standard fields we try to populate. A row is importable as long as it has a
# name or a valid email — anything else absent is reported as "missing" so the
# user can fill it in manually in the preview before approving.
STANDARD_FIELDS = [
    "candidate_id",
    "name",
    "email",
    "mentor",
    "joining_date",
    "end_date",
]

EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
VALID_STATUSES = {"pending", "active", "completed", "offboarded"}

FIELD_ALIASES = {
    "candidate id": "candidate_id",
    "candidateid": "candidate_id",
    "id": "candidate_id",
    "full name": "name",
    "candidate name": "name",
    "email address": "email",
    "joining date": "joining_date",
    "start date": "joining_date",
    "end date": "end_date",
    "mentor name": "mentor",
    "batch": "batch_name",
    "status": "status",
    "phone number": "phone",
    "contact": "phone",
    "college name": "college",
    "university": "college",
    "dept": "department",
}


def normalize_header(value: str) -> str:
    normalized = re.sub(r"[^a-z0-9]+", " ", value.strip().lower()).strip()
    return FIELD_ALIASES.get(normalized, normalized.replace(" ", "_"))


def _records_from_pdf(content: bytes) -> list[dict[str, Any]]:
    reader = PdfReader(io.BytesIO(content))
    text = "\n".join(page.extract_text() or "" for page in reader.pages)
    lines = [line.strip() for line in text.splitlines() if line.strip()]
    if not lines:
        return []

    delimiter = "," if "," in lines[0] else "\t" if "\t" in lines[0] else "|"
    rows = [[part.strip() for part in line.split(delimiter)] for line in lines]
    headers = [normalize_header(header) for header in rows[0]]
    return [dict(zip(headers, values, strict=False)) for values in rows[1:] if any(values)]


def parse_candidate_file(filename: str, content: bytes) -> list[dict[str, Any]]:
    suffix = filename.lower().rsplit(".", 1)[-1]
    if suffix == "csv":
        frame = pd.read_csv(io.BytesIO(content))
        frame.columns = [normalize_header(str(column)) for column in frame.columns]
        return frame.fillna("").to_dict(orient="records")
    if suffix in {"xlsx", "xls"}:
        frame = pd.read_excel(io.BytesIO(content))
        frame.columns = [normalize_header(str(column)) for column in frame.columns]
        return frame.fillna("").to_dict(orient="records")
    if suffix == "pdf":
        return _records_from_pdf(content)
    raise ValueError("Supported formats are CSV, XLSX, XLS, and PDF")


def _date_value(value: Any) -> date:
    if isinstance(value, datetime):
        return value.date()
    if isinstance(value, date):
        return value
    if value is None:
        raise ValueError("empty date")
    text = str(value).strip()
    if not text:
        raise ValueError("empty date")
    # Try day-first (common outside the US), then fall back to default parsing.
    parsed = pd.to_datetime(text, errors="coerce", dayfirst=True)
    if pd.isna(parsed):
        parsed = pd.to_datetime(text, errors="coerce")
    if pd.isna(parsed):
        raise ValueError(f"Unrecognized date: {text}")
    return parsed.date()


def _clean(value: Any) -> str:
    return "" if value is None else str(value).strip()


def prepare_candidate_rows(
    records: list[dict[str, Any]],
) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    """Normalize every parsed row leniently.

    Returns (importable, skipped). A row is importable when it has at least a
    name or a valid email; everything else absent is reported in ``missing`` so
    the user can fill it in manually before approving. ``skipped`` holds rows
    with neither name nor email (nothing to identify the person by).
    """
    importable: list[dict[str, Any]] = []
    skipped: list[dict[str, Any]] = []

    for index, source_row in enumerate(records, start=2):
        row = {normalize_header(str(key)): value for key, value in source_row.items()}

        name = _clean(row.get("name"))
        email = _clean(row.get("email")).lower()
        email_ok = bool(email) and bool(EMAIL_RE.match(email))

        joining_date = ""
        if _clean(row.get("joining_date")):
            try:
                joining_date = _date_value(row.get("joining_date")).isoformat()
            except Exception:
                joining_date = ""
        end_date = ""
        if _clean(row.get("end_date")):
            try:
                end_date = _date_value(row.get("end_date")).isoformat()
            except Exception:
                end_date = ""

        status = _clean(row.get("status")).lower() or "pending"
        if status not in VALID_STATUSES:
            status = "pending"

        normalized: dict[str, Any] = {
            "candidate_id": _clean(row.get("candidate_id")),
            "name": name,
            # Keep an invalid email visible so the user can correct it in the preview.
            "email": email,
            "mentor": _clean(row.get("mentor")),
            "joining_date": joining_date,
            "end_date": end_date,
            "status": status,
            "batch_name": _clean(row.get("batch_name")) or None,
            "phone": _clean(row.get("phone")) or None,
            "college": _clean(row.get("college")) or None,
            "department": _clean(row.get("department")) or None,
        }

        # "missing" = standard fields the user may want to fill in manually.
        missing = [field for field in STANDARD_FIELDS if not normalized[field]]
        if email and not email_ok and "email" not in missing:
            missing.append("email")
        normalized["missing"] = missing
        normalized["row"] = index

        if name or email_ok:
            importable.append(normalized)
        else:
            skipped.append(
                {"row": index, "data": normalized, "errors": ["Needs a name or a valid email"]}
            )

    return importable, skipped

