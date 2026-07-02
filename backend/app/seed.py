from sqlalchemy import func, select

from app.core.config import settings
from app.core.database import SessionLocal
from app.core.security import hash_password
from app.models import Template, TemplateCategory, User, UserRole
from app.services.documents import extract_placeholders


DEFAULT_TEMPLATES = [
    (
        "Offer Letter",
        TemplateCategory.onboarding,
        """Dear {{name}},

We are delighted to offer you an opportunity with Fraction Labs. Your candidate ID is {{candidate_id}}.

Your engagement begins on {{joining_date}} and concludes on {{end_date}}. {{mentor}} will be your mentor throughout the program.

Warm regards,
Fraction Labs HR Team""",
    ),
    (
        "Welcome Letter",
        TemplateCategory.onboarding,
        """Welcome to Fraction Labs, {{name}}!

We are excited to have you join us on {{joining_date}}. Your mentor, {{mentor}}, will help you get settled and make the most of your experience.

Welcome aboard.""",
    ),
    (
        "NDA",
        TemplateCategory.onboarding,
        """NON-DISCLOSURE AGREEMENT

This agreement is made with {{name}} (Candidate ID: {{candidate_id}}) for the period from {{joining_date}} to {{end_date}}.

The candidate agrees to protect all confidential information shared during their engagement with Fraction Labs.""",
    ),
    (
        "Attendance Warning",
        TemplateCategory.internship,
        """Dear {{name}},

This letter is a formal notice regarding attendance during your program. Please connect with your mentor, {{mentor}}, to discuss the next steps.""",
    ),
    (
        "Performance Letter",
        TemplateCategory.internship,
        """Dear {{name}},

This letter records your performance discussion with Fraction Labs. Your mentor, {{mentor}}, will guide you through the agreed development plan.""",
    ),
    (
        "Completion Certificate",
        TemplateCategory.completion,
        """CERTIFICATE OF COMPLETION

This is to certify that {{name}} ({{candidate_id}}) successfully completed the Fraction Labs program from {{joining_date}} to {{end_date}} under the mentorship of {{mentor}}.""",
    ),
    (
        "Experience Letter",
        TemplateCategory.completion,
        """TO WHOM IT MAY CONCERN

{{name}} was associated with Fraction Labs from {{joining_date}} to {{end_date}}. We appreciate their contributions and wish them success.""",
    ),
    (
        "Relieving Letter",
        TemplateCategory.offboarding,
        """Dear {{name}},

This confirms that you are relieved from your responsibilities at Fraction Labs effective {{end_date}}. We wish you the very best.""",
    ),
    (
        "Exit Letter",
        TemplateCategory.offboarding,
        """Dear {{name}},

As your engagement concludes on {{end_date}}, thank you for your time with Fraction Labs. Please complete the exit formalities with {{mentor}}.""",
    ),
]


async def seed_default_templates() -> None:
    async with SessionLocal() as db:
        count = await db.scalar(select(func.count(Template.id)))
        if count:
            return
        for name, category, body in DEFAULT_TEMPLATES:
            db.add(
                Template(
                    name=name,
                    category=category,
                    body_text=body,
                    description=f"Default {category.value} template",
                    placeholders=extract_placeholders(body),
                )
            )
        await db.commit()


async def seed_initial_admin() -> None:
    """Create the bootstrap admin account if no users exist yet."""
    async with SessionLocal() as db:
        count = await db.scalar(select(func.count(User.id)))
        if count:
            return
        db.add(
            User(
                name=settings.initial_admin_name,
                email=settings.initial_admin_email.lower(),
                password_hash=hash_password(settings.initial_admin_password),
                role=UserRole.admin,
            )
        )
        await db.commit()

