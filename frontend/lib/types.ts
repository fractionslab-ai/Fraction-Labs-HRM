export type UserRole = "admin" | "hr_manager" | "mentor";

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  is_active: boolean;
}

export interface TokenResponse {
  access_token: string;
  token_type: string;
  user: AuthUser;
}

export interface SmtpSettings {
  id: string;
  provider: string;
  host: string;
  port: number;
  username: string;
  from_email: string;
  from_name: string;
  use_tls: boolean;
  is_active: boolean;
  configured: boolean;
  updated_at: string;
}

export type LetterheadStyle = "modern" | "classic" | "minimal";

export interface Branding {
  id: string;
  company_name: string;
  tagline?: string | null;
  address?: string | null;
  email?: string | null;
  phone?: string | null;
  website?: string | null;
  letterhead_style: LetterheadStyle;
  accent_color: string;
  logo_scale: number;
  body_font: string;
  has_logo: boolean;
  updated_at: string;
}

export type CandidateStatus = "pending" | "active" | "completed" | "offboarded";
export type EmailStatus =
  | "draft"
  | "scheduled"
  | "sent"
  | "delivered"
  | "opened"
  | "failed";

export interface Candidate {
  id: string;
  candidate_id: string;
  name: string;
  email: string;
  mentor: string;
  joining_date: string;
  end_date: string;
  status: CandidateStatus;
  batch_id?: string | null;
  phone?: string | null;
  college?: string | null;
  department?: string | null;
  notes?: string | null;
  created_at: string;
  updated_at: string;
}

export interface Batch {
  id: string;
  name: string;
  description?: string | null;
  start_date: string;
  end_date: string;
  mentor: string;
  is_archived: boolean;
  candidate_count: number;
  created_at: string;
  updated_at: string;
}

export interface Activity {
  id: string;
  action: string;
  entity_type: string;
  entity_id?: string | null;
  user_name: string;
  description: string;
  metadata_json: Record<string, unknown>;
  timestamp: string;
}

export interface Template {
  id: string;
  name: string;
  category: "onboarding" | "internship" | "completion" | "offboarding";
  description?: string | null;
  original_filename?: string | null;
  storage_path?: string | null;
  body_text?: string | null;
  body_html?: string | null;
  placeholders: string[];
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface GeneratedDocument {
  id: string;
  candidate_id: string;
  template_id?: string | null;
  name: string;
  document_type: string;
  storage_path: string;
  public_url?: string | null;
  generated_by: string;
  metadata_json: Record<string, string>;
  created_at: string;
}

export interface EmailRecord {
  id: string;
  candidate_id?: string | null;
  recipient: string;
  subject: string;
  body_html: string;
  template_name?: string | null;
  provider_id?: string | null;
  status: EmailStatus;
  scheduled_at?: string | null;
  sent_at?: string | null;
  delivered_at?: string | null;
  opened_at?: string | null;
  error_message?: string | null;
  attachment_document_ids?: string[];
  created_at: string;
}

export interface DashboardData {
  stats: {
    total_candidates: number;
    active_candidates: number;
    completed_candidates: number;
    offboarded_candidates: number;
    emails_sent: number;
    documents_generated: number;
  };
  recent_activity: Activity[];
  batch_summary: Array<{
    id: string;
    name: string;
    mentor: string;
    start_date: string;
    end_date: string;
    total_candidates: number;
    active_candidates: number;
    progress: number;
  }>;
}

export interface ImportValidation {
  job_id: string;
  filename: string;
  source_type: string;
  total_records: number;
  valid_records: number;
  invalid_records: number;
  rows: Array<Record<string, string>>;
  errors: Array<{
    row: number;
    data: Record<string, string>;
    errors: string[];
  }>;
}

