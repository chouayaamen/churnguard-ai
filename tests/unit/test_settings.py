"""Tests for environment-driven application settings."""

from __future__ import annotations

from pathlib import Path

import pytest
from pydantic import ValidationError

from churnguard.config import Settings, get_settings
from churnguard.config.settings import DEFAULT_DATABASE_DRIVER

ENV_VARS = (
    "DATABASE_URL",
    "POSTGRES_HOST",
    "POSTGRES_PORT",
    "POSTGRES_DB",
    "POSTGRES_USER",
    "POSTGRES_PASSWORD",
    "LOG_LEVEL",
    "LOG_JSON",
)


@pytest.fixture(autouse=True)
def clean_database_environment(monkeypatch: pytest.MonkeyPatch) -> None:
    """Isolate tests from any real local environment or .env values."""
    for name in ENV_VARS:
        monkeypatch.delenv(name, raising=False)


def _settings(**kwargs: object) -> Settings:
    return Settings(_env_file=None, **kwargs)  # type: ignore[arg-type, call-arg]


def test_loads_database_url(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv(
        "DATABASE_URL", "postgresql+psycopg://churnguard:super-secret@db.local:5433/churnguard"
    )

    settings = _settings()

    assert settings.sqlalchemy_url.drivername == "postgresql+psycopg"
    assert settings.sqlalchemy_url.username == "churnguard"
    assert settings.sqlalchemy_url.password == "super-secret"
    assert settings.sqlalchemy_url.host == "db.local"
    assert settings.sqlalchemy_url.port == 5433
    assert settings.sqlalchemy_url.database == "churnguard"
    assert "super-secret" not in settings.safe_database_url
    assert "***" in settings.safe_database_url


def test_builds_url_from_postgres_components(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("POSTGRES_HOST", "localhost")
    monkeypatch.setenv("POSTGRES_PORT", "5432")
    monkeypatch.setenv("POSTGRES_DB", "churnguard")
    monkeypatch.setenv("POSTGRES_USER", "churnguard_user")
    monkeypatch.setenv("POSTGRES_PASSWORD", "p@ss:w/rd#1")

    settings = _settings()

    assert settings.sqlalchemy_url.drivername == DEFAULT_DATABASE_DRIVER
    assert settings.sqlalchemy_url.host == "localhost"
    assert settings.sqlalchemy_url.port == 5432
    assert settings.sqlalchemy_url.database == "churnguard"
    assert settings.sqlalchemy_url.username == "churnguard_user"
    assert settings.sqlalchemy_url.password == "p@ss:w/rd#1"
    assert "p@ss:w/rd#1" not in settings.safe_database_url
    rendered = settings.sqlalchemy_url.render_as_string(hide_password=False)
    assert "p%40ss%3Aw%2Frd%231" in rendered


def test_components_use_default_host_and_port(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("POSTGRES_DB", "churnguard")
    monkeypatch.setenv("POSTGRES_USER", "user")
    monkeypatch.setenv("POSTGRES_PASSWORD", "pw")

    settings = _settings()

    assert settings.sqlalchemy_url.host == "localhost"
    assert settings.sqlalchemy_url.port == 5432


def test_database_url_takes_precedence_over_components(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("DATABASE_URL", "postgresql+psycopg://from_url:pw@url-host:5432/url_db")
    monkeypatch.setenv("POSTGRES_DB", "component_db")
    monkeypatch.setenv("POSTGRES_USER", "component_user")
    monkeypatch.setenv("POSTGRES_PASSWORD", "component_pw")

    settings = _settings()

    assert settings.sqlalchemy_url.database == "url_db"
    assert settings.sqlalchemy_url.host == "url-host"


def test_blank_database_url_falls_back_to_components(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("DATABASE_URL", "   ")
    monkeypatch.setenv("POSTGRES_DB", "churnguard")
    monkeypatch.setenv("POSTGRES_USER", "user")
    monkeypatch.setenv("POSTGRES_PASSWORD", "pw")

    settings = _settings()

    assert settings.sqlalchemy_url.database == "churnguard"


def test_missing_database_configuration_has_actionable_error() -> None:
    with pytest.raises(ValidationError) as exc_info:
        _settings()

    message = str(exc_info.value)
    assert "DATABASE_URL" in message
    assert "POSTGRES_DB" in message
    assert "POSTGRES_USER" in message
    assert "POSTGRES_PASSWORD" in message


def test_partial_components_report_the_missing_variables(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("POSTGRES_DB", "churnguard")
    monkeypatch.setenv("POSTGRES_USER", "user")

    with pytest.raises(ValidationError, match="missing: POSTGRES_PASSWORD"):
        _settings()


def test_blank_component_is_treated_as_missing(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("POSTGRES_DB", "churnguard")
    monkeypatch.setenv("POSTGRES_USER", "user")
    monkeypatch.setenv("POSTGRES_PASSWORD", "   ")

    with pytest.raises(ValidationError, match="POSTGRES_PASSWORD"):
        _settings()


def test_invalid_port_is_rejected(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("POSTGRES_DB", "churnguard")
    monkeypatch.setenv("POSTGRES_USER", "user")
    monkeypatch.setenv("POSTGRES_PASSWORD", "pw")
    monkeypatch.setenv("POSTGRES_PORT", "70000")

    with pytest.raises(ValidationError):
        _settings()


def test_logging_defaults_and_overrides(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("POSTGRES_DB", "churnguard")
    monkeypatch.setenv("POSTGRES_USER", "user")
    monkeypatch.setenv("POSTGRES_PASSWORD", "pw")

    defaults = _settings()
    assert defaults.log_level == "INFO"
    assert defaults.log_json is True

    monkeypatch.setenv("LOG_LEVEL", "DEBUG")
    monkeypatch.setenv("LOG_JSON", "false")
    overridden = _settings()
    assert overridden.log_level == "DEBUG"
    assert overridden.log_json is False


def test_invalid_log_level_is_rejected(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("POSTGRES_DB", "churnguard")
    monkeypatch.setenv("POSTGRES_USER", "user")
    monkeypatch.setenv("POSTGRES_PASSWORD", "pw")
    monkeypatch.setenv("LOG_LEVEL", "LOUD")

    with pytest.raises(ValidationError):
        _settings()


def test_reads_values_from_env_file(tmp_path: Path) -> None:
    env_file = tmp_path / ".env"
    env_file.write_text(
        "DATABASE_URL=postgresql+psycopg://file_user:file_pw@file-host:5432/file_db\n"
        "LOG_LEVEL=WARNING\n",
        encoding="utf-8",
    )

    settings = Settings(_env_file=env_file)  # type: ignore[call-arg]

    assert settings.sqlalchemy_url.database == "file_db"
    assert settings.sqlalchemy_url.username == "file_user"
    assert settings.log_level == "WARNING"


def test_get_settings_is_cached(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("DATABASE_URL", "postgresql+psycopg://user:pw@localhost:5432/churnguard")
    get_settings.cache_clear()
    try:
        first = get_settings()
        second = get_settings()
        assert first is second
    finally:
        get_settings.cache_clear()
