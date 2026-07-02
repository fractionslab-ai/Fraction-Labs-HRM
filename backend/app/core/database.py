import ssl
from collections.abc import AsyncGenerator

from sqlalchemy.engine import make_url
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine
from sqlalchemy.orm import DeclarativeBase

from app.core.config import settings


class Base(DeclarativeBase):
    pass


def _normalized_db_url() -> str:
    """Accept whatever the provider hands you and make it a valid async URL:
    - `postgres://` / `postgresql://`  ->  `postgresql+asyncpg://`
    - strip `sslmode` / `channel_binding` query args (asyncpg doesn't accept
      them; TLS is configured via connect_args instead).
    """
    raw = settings.database_url
    for prefix in ("postgres://", "postgresql://"):
        if raw.startswith(prefix):
            raw = "postgresql+asyncpg://" + raw[len(prefix) :]
            break
    url = make_url(raw)
    if url.query:
        cleaned = {k: v for k, v in url.query.items() if k not in ("sslmode", "channel_binding")}
        url = url.set(query=cleaned)
    return url.render_as_string(hide_password=False)


DATABASE_URL = _normalized_db_url()


def _engine_kwargs() -> dict:
    """Managed Postgres (Aiven/Supabase/Neon/etc.) requires TLS. Enable an
    encrypted connection for remote Postgres hosts; local/SQLite stay plain."""
    url = make_url(DATABASE_URL)
    kwargs: dict = {"echo": settings.app_env == "development", "pool_pre_ping": True}
    is_remote_pg = url.drivername.startswith("postgresql") and url.host not in (
        None,
        "localhost",
        "127.0.0.1",
    )
    if is_remote_pg:
        ssl_ctx = ssl.create_default_context()
        # Encrypt without requiring the provider's CA bundle (equivalent to
        # sslmode=require). asyncpg accepts an SSLContext via connect_args.
        ssl_ctx.check_hostname = False
        ssl_ctx.verify_mode = ssl.CERT_NONE
        kwargs["connect_args"] = {"ssl": ssl_ctx}
    return kwargs


engine = create_async_engine(DATABASE_URL, **_engine_kwargs())
SessionLocal = async_sessionmaker(engine, class_=AsyncSession, expire_on_commit=False)


async def get_db() -> AsyncGenerator[AsyncSession, None]:
    async with SessionLocal() as session:
        try:
            yield session
        except Exception:
            await session.rollback()
            raise


async def create_database_tables() -> None:
    from app import models  # noqa: F401

    async with engine.begin() as connection:
        await connection.run_sync(Base.metadata.create_all)

