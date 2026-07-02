from __future__ import annotations

from datetime import date, datetime
from typing import Any

from pydantic import BaseModel, ConfigDict, EmailStr, Field, model_validator

from app.models import CandidateStatus, EmailStatus, TemplateCategory, UserRole


class ORMModel(BaseModel):
    model_config = ConfigDict(from_attributes=True, use_enum_values=True)


class MessageResponse(BaseModel):
    message: str


class UserRead(ORMModel):
    id: str
    name: str
    email: EmailStr
    role: UserRole
    is_active: bool


class LoginRequest(BaseModel):
    email: EmailStr
    password: str = Field(min_length=1)


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserRead


class UserCreate(BaseModel):
    name: str = Field(min_length=2, max_length=160)
    email: EmailStr
    password: str = Field(min_length=8, max_length=128)
    role: UserRole = UserRole.hr_manager


class UserUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=160)
    role: UserRole | None = None
    is_active: bool | None = None


class ChangePasswordRequest(BaseModel):
    current_password: str = Field(min_length=1)
    new_password: str = Field(min_length=8, max_length=128)


class BatchBase(BaseModel):
    name: str = Field(min_length=2, max_length=180)
    description: str | None = None
    start_date: date
    end_date: date
    mentor: str = Field(min_length=2, max_length=160)

    @model_validator(mode="after")
    def validate_dates(self) -> BatchBase:
        if self.end_date < self.start_date:
            raise ValueError("End date must be on or after the start date")
        return self


class BatchCreate(BatchBase):
    pass


class BatchUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=180)
    description: str | None = None
    start_date: date | None = None
    end_date: date | None = None
    mentor: str | None = Field(default=None, min_length=2, max_length=160)
    is_archived: bool | None = None


class BatchRead(ORMModel):
    id: str
    name: str
    description: str | None = None
    start_date: date
    end_date: date
    mentor: str
    is_archived: bool
    created_at: datetime
    updated_at: datetime
    candidate_count: int = 0


class CandidateBase(BaseModel):
    candidate_id: str = Field(min_length=2, max_length=80)
    name: str = Field(min_length=2, max_length=180)
    email: EmailStr
    mentor: str = Field(min_length=2, max_length=160)
    joining_date: date
    end_date: date
    status: CandidateStatus = CandidateStatus.pending
    batch_id: str | None = None
    phone: str | None = Field(default=None, max_length=40)
    college: str | None = Field(default=None, max_length=200)
    department: str | None = Field(default=None, max_length=160)
    notes: str | None = None

    @model_validator(mode="after")
    def validate_dates(self) -> CandidateBase:
        if self.end_date < self.joining_date:
            raise ValueError("End date must be on or after the joining date")
        return self


class CandidateCreate(CandidateBase):
    pass


class CandidateUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=180)
    email: EmailStr | None = None
    mentor: str | None = Field(default=None, min_length=2, max_length=160)
    joining_date: date | None = None
    end_date: date | None = None
    status: CandidateStatus | None = None
    batch_id: str | None = None
    phone: str | None = Field(default=None, max_length=40)
    college: str | None = Field(default=None, max_length=200)
    department: str | None = Field(default=None, max_length=160)
    notes: str | None = None


class BulkDeleteRequest(BaseModel):
    ids: list[str] = []
    # When true, delete every candidate matching the optional filters below
    # (used for "select all across all pages" / clear the whole list).
    all: bool = False
    search: str | None = None
    status: CandidateStatus | None = None


class CandidateRead(ORMModel):
    id: str
    candidate_id: str
    name: str | None = None
    # Plain str (not EmailStr): reading must never 500 on imported/edited data.
    email: str | None = None
    mentor: str | None = None
    joining_date: date | None = None
    end_date: date | None = None
    status: CandidateStatus
    batch_id: str | None
    phone: str | None
    college: str | None
    department: str | None
    notes: str | None
    created_at: datetime
    updated_at: datetime


class CandidateDetail(CandidateRead):
    documents: list[DocumentRead] = []
    emails: list[EmailRead] = []
    credential: CredentialRead | None = None


class PaginatedCandidates(BaseModel):
    items: list[CandidateRead]
    total: int
    page: int
    page_size: int
    pages: int


class TemplateCreate(BaseModel):
    name: str = Field(min_length=2, max_length=180)
    category: TemplateCategory
    description: str | None = None
    body_text: str | None = None
    body_html: str | None = None


class TemplateUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=180)
    category: TemplateCategory | None = None
    description: str | None = None
    body_text: str | None = None
    body_html: str | None = None
    is_active: bool | None = None


class TemplateRead(ORMModel):
    id: str
    name: str
    category: TemplateCategory
    description: str | None
    original_filename: str | None
    storage_path: str | None
    body_text: str | None
    body_html: str | None = None
    placeholders: list[str]
    is_active: bool
    created_at: datetime
    updated_at: datetime


class DocumentGenerateRequest(BaseModel):
    template_id: str
    candidate_ids: list[str] = Field(min_length=1)
    output_format: str = Field(default="pdf", pattern="^(pdf|docx)$")


class DocumentRead(ORMModel):
    id: str
    candidate_id: str
    template_id: str | None
    name: str
    document_type: str
    storage_path: str
    public_url: str | None
    generated_by: str
    metadata_json: dict[str, Any]
    created_at: datetime


class EmailSendRequest(BaseModel):
    candidate_ids: list[str] = Field(min_length=1)
    subject: str = Field(min_length=2, max_length=300)
    body_html: str = Field(min_length=2)
    template_name: str | None = None
    scheduled_at: datetime | None = None
    document_ids: list[str] = []  # generated documents to attach


class EmailRead(ORMModel):
    id: str
    candidate_id: str | None
    recipient: str
    subject: str
    body_html: str
    template_name: str | None
    provider_id: str | None
    status: EmailStatus
    scheduled_at: datetime | None
    sent_at: datetime | None
    delivered_at: datetime | None
    opened_at: datetime | None
    error_message: str | None
    attachment_document_ids: list[str] = []
    created_at: datetime


class CredentialGenerateRequest(BaseModel):
    candidate_id: str
    email_credentials: bool = False


class CredentialRead(ORMModel):
    id: str
    candidate_id: str
    username: str
    secret_fingerprint: str
    must_reset: bool
    generated_at: datetime
    last_emailed_at: datetime | None


class CredentialGenerated(CredentialRead):
    temporary_password: str


class ActivityRead(ORMModel):
    id: str
    action: str
    entity_type: str
    entity_id: str | None
    user_name: str
    description: str
    metadata_json: dict[str, Any]
    timestamp: datetime


class ImportValidation(BaseModel):
    job_id: str
    filename: str
    source_type: str
    total_records: int
    valid_records: int
    invalid_records: int
    rows: list[dict[str, Any]]
    errors: list[dict[str, Any]]


class ImportApproveRequest(BaseModel):
    batch_id: str | None = None
    skip_duplicates: bool = True
    # Optional client-edited rows (the preview lets users fill missing fields).
    rows: list[dict[str, Any]] | None = None


class ImportApproveResponse(BaseModel):
    imported_count: int
    skipped_count: int
    message: str


class DashboardStats(BaseModel):
    total_candidates: int
    active_candidates: int
    completed_candidates: int
    offboarded_candidates: int
    emails_sent: int
    documents_generated: int


class BatchSummary(BaseModel):
    id: str
    name: str
    mentor: str
    start_date: date
    end_date: date
    total_candidates: int
    active_candidates: int
    progress: int


class DashboardResponse(BaseModel):
    stats: DashboardStats
    recent_activity: list[ActivityRead]
    batch_summary: list[BatchSummary]


class SmtpSettingsRead(ORMModel):
    id: str
    provider: str
    host: str
    port: int
    username: str
    from_email: EmailStr
    from_name: str
    use_tls: bool
    is_active: bool
    configured: bool = True
    updated_at: datetime


class SmtpSettingsUpdate(BaseModel):
    provider: str = Field(default="custom", max_length=40)
    host: str = Field(min_length=1, max_length=255)
    port: int = Field(default=587, ge=1, le=65535)
    username: str = Field(min_length=1, max_length=255)
    # Optional so the saved password is preserved when left blank on update.
    password: str | None = Field(default=None, max_length=512)
    from_email: EmailStr
    from_name: str = Field(default="Fraction Labs HR", max_length=160)
    use_tls: bool = True
    is_active: bool = True


class SmtpTestRequest(BaseModel):
    to: EmailStr


LETTERHEAD_STYLES = ("modern", "classic", "minimal")


class BrandingRead(ORMModel):
    id: str
    company_name: str
    tagline: str | None = None
    address: str | None = None
    email: str | None = None
    phone: str | None = None
    website: str | None = None
    letterhead_style: str = "modern"
    accent_color: str = "#1d4ed8"
    logo_scale: int = 16
    body_font: str = "Helvetica"
    has_logo: bool = False
    updated_at: datetime


class BrandingUpdate(BaseModel):
    company_name: str = Field(min_length=1, max_length=160)
    tagline: str | None = Field(default=None, max_length=200)
    address: str | None = Field(default=None, max_length=400)
    email: str | None = Field(default=None, max_length=320)
    phone: str | None = Field(default=None, max_length=60)
    website: str | None = Field(default=None, max_length=200)
    letterhead_style: str = Field(default="modern", pattern="^(modern|classic|minimal)$")
    accent_color: str = Field(default="#1d4ed8", max_length=9)
    logo_scale: int = Field(default=16, ge=8, le=48)
    body_font: str = Field(default="Helvetica", pattern="^(Helvetica|Times-Roman|Courier)$")


CandidateDetail.model_rebuild()

