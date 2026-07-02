from fastapi import APIRouter, Depends

from app.api.routes import (
    activities,
    batches,
    candidates,
    credentials,
    dashboard,
    documents,
    emails,
    imports,
    settings,
    templates,
)
from app.core.auth import get_current_user

api_router = APIRouter(dependencies=[Depends(get_current_user)])
api_router.include_router(dashboard.router)
api_router.include_router(imports.router)
api_router.include_router(batches.router)
api_router.include_router(candidates.router)
api_router.include_router(templates.router)
api_router.include_router(documents.router)
api_router.include_router(emails.router)
api_router.include_router(credentials.router)
api_router.include_router(activities.router)
api_router.include_router(settings.router)
