"""SQLAlchemy engine factory for PostgreSQL."""

from __future__ import annotations

from sqlalchemy import Engine, create_engine

from churnguard.config import Settings


def create_db_engine(settings: Settings | None = None) -> Engine:
    """Create a SQLAlchemy engine from application settings.

    Args:
        settings: Optional settings instance. When omitted, settings are loaded
            from environment variables / the local ``.env`` file.

    Returns:
        A configured SQLAlchemy :class:`Engine` using the psycopg 3 driver.
    """
    resolved = settings if settings is not None else Settings()
    return create_engine(resolved.sqlalchemy_url, pool_pre_ping=True)
