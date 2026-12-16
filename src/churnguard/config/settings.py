"""Environment-driven application settings.

Secrets (database credentials) come from environment variables or a local,
git-ignored ``.env`` file. Never commit real credentials.
"""

from __future__ import annotations

from functools import lru_cache
from typing import Literal, Self

from pydantic import Field, SecretStr, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict
from sqlalchemy.engine import URL, make_url

LogLevel = Literal["DEBUG", "INFO", "WARNING", "ERROR", "CRITICAL"]

DEFAULT_DATABASE_DRIVER = "postgresql+psycopg"
_REQUIRED_COMPONENT_ENV_VARS = (
    "POSTGRES_DB",
    "POSTGRES_USER",
    "POSTGRES_PASSWORD",
)


class Settings(BaseSettings):
    """Application settings loaded from environment variables and ``.env``.

    Database configuration can be supplied either as a single ``DATABASE_URL``
    or as ``POSTGRES_HOST``, ``POSTGRES_PORT``, ``POSTGRES_DB``,
    ``POSTGRES_USER`` and ``POSTGRES_PASSWORD``. When both are present,
    ``DATABASE_URL`` wins.
    """

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        case_sensitive=False,
        extra="ignore",
    )

    database_url: SecretStr | None = None
    postgres_host: str = "localhost"
    postgres_port: int = Field(default=5432, ge=1, le=65535)
    postgres_db: str | None = None
    postgres_user: str | None = None
    postgres_password: SecretStr | None = None

    log_level: LogLevel = "INFO"
    log_json: bool = True

    @model_validator(mode="after")
    def _validate_database_configuration(self) -> Self:
        if self._has_database_url():
            return self
        missing = [
            name
            for name, value in zip(
                _REQUIRED_COMPONENT_ENV_VARS,
                (self.postgres_db, self.postgres_user, self.postgres_password),
                strict=True,
            )
            if value is None or not self._secret_or_text(value).strip()
        ]
        if missing:
            raise ValueError(
                "Database configuration is incomplete: set DATABASE_URL or provide all of "
                f"POSTGRES_DB, POSTGRES_USER, POSTGRES_PASSWORD (missing: {', '.join(missing)}). "
                "Copy .env.example to .env and fill in local credentials."
            )
        return self

    def _has_database_url(self) -> bool:
        return self.database_url is not None and bool(self.database_url.get_secret_value().strip())

    @staticmethod
    def _secret_or_text(value: str | SecretStr) -> str:
        return value.get_secret_value() if isinstance(value, SecretStr) else value

    @property
    def sqlalchemy_url(self) -> URL:
        """Return the SQLAlchemy database URL (with credentials)."""
        if self._has_database_url():
            assert self.database_url is not None  # guaranteed by _has_database_url
            return make_url(self.database_url.get_secret_value())
        assert self.postgres_db is not None
        assert self.postgres_user is not None
        assert self.postgres_password is not None
        return URL.create(
            drivername=DEFAULT_DATABASE_DRIVER,
            username=self.postgres_user,
            password=self.postgres_password.get_secret_value(),
            host=self.postgres_host,
            port=self.postgres_port,
            database=self.postgres_db,
        )

    @property
    def safe_database_url(self) -> str:
        """Return the database URL with the password masked, safe for logs."""
        return self.sqlalchemy_url.render_as_string(hide_password=True)


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    """Return a cached application settings instance."""
    return Settings()
