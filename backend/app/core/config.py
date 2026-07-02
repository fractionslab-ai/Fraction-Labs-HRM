from functools import lru_cache
from pathlib import Path

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=(".env", "../.env"),
        env_file_encoding="utf-8",
        extra="ignore",
        case_sensitive=False,
    )

    app_name: str = "Fraction Labs HRM"
    app_env: str = "development"
    app_secret_key: str = "development-only-secret"
    api_prefix: str = "/api/v1"
    frontend_url: str = "http://localhost:3000"
    database_url: str = "sqlite+aiosqlite:///./hrm.db"

    jwt_algorithm: str = "HS256"
    access_token_expire_minutes: int = 60 * 12

    initial_admin_name: str = "HR Administrator"
    initial_admin_email: str = "fractionslab@gmail.com"
    initial_admin_password: str = "HRM@FL2026!123"

    # Letterhead / branding used on generated documents.
    company_name: str = "Fraction Labs"
    company_tagline: str = "People Operations"
    company_address: str = "4th Floor, Tech Park, Bengaluru, Karnataka 560103, India"
    company_email: str = "hr@fractionlabs.com"
    company_website: str = "www.fractionlabs.com"
    company_phone: str = "+91 80 4567 8900"

    supabase_url: str | None = None
    supabase_service_role_key: str | None = None
    supabase_storage_bucket: str = "hrm-documents"

    resend_api_key: str | None = None
    resend_from_email: str = "Fraction Labs HR <hr@example.com>"
    resend_webhook_secret: str | None = None

    # Brevo (HTTPS API, works where SMTP is blocked; free tier needs only a
    # single *verified sender* email — no domain required).
    brevo_api_key: str | None = None
    brevo_from_email: str = "fractionslab@gmail.com"
    brevo_from_name: str = "Fraction Labs HR"

    local_storage_path: Path = Field(default=Path("storage"))
    max_upload_size_mb: int = 20

    @property
    def is_production(self) -> bool:
        return self.app_env.lower() == "production"


@lru_cache
def get_settings() -> Settings:
    return Settings()


settings = get_settings()
