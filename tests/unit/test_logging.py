"""Tests for structured logging configuration."""

from __future__ import annotations

import json
import logging
from collections.abc import Iterator

import pytest

from churnguard.logging import JsonFormatter, configure_logging


@pytest.fixture
def restore_logging() -> Iterator[None]:
    """Remove ChurnGuard handlers and restore the root level after a test."""
    root = logging.getLogger()
    original_level = root.level
    yield
    for handler in list(root.handlers):
        if getattr(handler, "_churnguard_handler", False):
            root.removeHandler(handler)
            handler.close()
    root.setLevel(original_level)


def _json_lines(stderr: str) -> list[dict[str, object]]:
    records: list[dict[str, object]] = []
    for line in stderr.splitlines():
        line = line.strip()
        if line.startswith("{"):
            records.append(json.loads(line))
    return records


def test_json_logging_emits_structured_record(
    capsys: pytest.CaptureFixture[str], restore_logging: None
) -> None:
    configure_logging("INFO", json_output=True)
    logger = logging.getLogger("churnguard.tests.json")

    logger.info("generation step completed", extra={"account_id": 7, "rows": 42})

    records = _json_lines(capsys.readouterr().err)
    assert len(records) == 1
    record = records[0]
    assert record["level"] == "INFO"
    assert record["logger"] == "churnguard.tests.json"
    assert record["message"] == "generation step completed"
    assert record["account_id"] == 7
    assert record["rows"] == 42
    timestamp = record["timestamp"]
    assert isinstance(timestamp, str)
    assert timestamp.endswith("Z")


def test_human_readable_logging(capsys: pytest.CaptureFixture[str], restore_logging: None) -> None:
    configure_logging("INFO", json_output=False)
    logger = logging.getLogger("churnguard.tests.text")

    logger.warning("disk almost full", extra={"percent": 91})

    err = capsys.readouterr().err
    assert "WARNING" in err
    assert "churnguard.tests.text" in err
    assert "disk almost full" in err
    assert "{" not in err.split("disk almost full")[0]


def test_level_filtering(capsys: pytest.CaptureFixture[str], restore_logging: None) -> None:
    configure_logging("WARNING", json_output=True)
    logger = logging.getLogger("churnguard.tests.levels")

    logger.info("should not appear")
    logger.error("should appear")

    err = capsys.readouterr().err
    assert "should not appear" not in err
    records = _json_lines(err)
    assert [record["message"] for record in records] == ["should appear"]


def test_configure_logging_is_idempotent(restore_logging: None) -> None:
    configure_logging("INFO", json_output=True)
    configure_logging("DEBUG", json_output=False)

    root = logging.getLogger()
    tagged = [h for h in root.handlers if getattr(h, "_churnguard_handler", False)]
    assert len(tagged) == 1
    assert root.level == logging.DEBUG


def test_invalid_level_raises_value_error(restore_logging: None) -> None:
    with pytest.raises(ValueError, match="Unknown log level"):
        configure_logging("LOUD")  # type: ignore[arg-type]


def test_exceptions_are_serialized(
    capsys: pytest.CaptureFixture[str], restore_logging: None
) -> None:
    configure_logging("INFO", json_output=True)
    logger = logging.getLogger("churnguard.tests.exc")

    try:
        raise ValueError("bad value")
    except ValueError:
        logger.exception("operation failed")

    records = _json_lines(capsys.readouterr().err)
    assert len(records) == 1
    exception = records[0].get("exception")
    assert isinstance(exception, str)
    assert "ValueError: bad value" in exception


def test_formatter_handles_non_json_native_values() -> None:
    formatter = JsonFormatter()
    record = logging.LogRecord(
        name="churnguard.tests.formatter",
        level=logging.INFO,
        pathname=__file__,
        lineno=1,
        msg="payload",
        args=(),
        exc_info=None,
    )
    record.payload = {"nested": {1, 2}}

    parsed = json.loads(formatter.format(record))
    assert parsed["payload"] == {"nested": "{1, 2}"}
