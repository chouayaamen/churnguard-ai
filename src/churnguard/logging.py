"""Structured logging configuration using the standard library.

No third-party logging dependency is introduced at this stage. Logs are
emitted to stderr and can be rendered as single-line JSON for machine parsing
or as compact human-readable text for local development.
"""

from __future__ import annotations

import json
import logging
import sys
from datetime import UTC, datetime
from typing import Any

from churnguard.config.settings import LogLevel

_HANDLER_MARKER = "_churnguard_handler"

_RESERVED_RECORD_ATTRS: frozenset[str] = frozenset(
    vars(logging.LogRecord("", 0, "", 0, "", (), None)).keys()
) | {"message", "asctime", "taskName"}


class JsonFormatter(logging.Formatter):
    """Format log records as single-line JSON objects with UTC timestamps."""

    def format(self, record: logging.LogRecord) -> str:
        payload: dict[str, Any] = {
            "timestamp": datetime.fromtimestamp(record.created, tz=UTC)
            .isoformat(timespec="milliseconds")
            .replace("+00:00", "Z"),
            "level": record.levelname,
            "logger": record.name,
            "message": record.getMessage(),
        }
        if record.exc_info:
            payload["exception"] = self.formatException(record.exc_info)
        for key, value in record.__dict__.items():
            if key not in _RESERVED_RECORD_ATTRS and not key.startswith("_"):
                payload[key] = value
        return json.dumps(payload, default=str, ensure_ascii=False)


def configure_logging(level: LogLevel = "INFO", *, json_output: bool = True) -> None:
    """Configure the root logger for ChurnGuard AI.

    Safe to call more than once: handlers installed by a previous call are
    replaced rather than duplicated, and handlers added by other tools (for
    example pytest's log capture) are left untouched.

    Args:
        level: Logging level name.
        json_output: Emit JSON lines when true, human-readable text otherwise.
    """
    normalized = level.upper()
    numeric_level = logging.getLevelNamesMapping().get(normalized)
    if numeric_level is None:
        valid = ", ".join(name for name in ("DEBUG", "INFO", "WARNING", "ERROR", "CRITICAL"))
        raise ValueError(f"Unknown log level {level!r}; expected one of: {valid}")

    root_logger = logging.getLogger()
    root_logger.setLevel(numeric_level)

    for handler in list(root_logger.handlers):
        if getattr(handler, _HANDLER_MARKER, False):
            root_logger.removeHandler(handler)
            handler.close()

    handler = logging.StreamHandler(sys.stderr)
    setattr(handler, _HANDLER_MARKER, True)
    if json_output:
        handler.setFormatter(JsonFormatter())
    else:
        handler.setFormatter(
            logging.Formatter(
                fmt="%(asctime)s %(levelname)s %(name)s %(message)s",
                datefmt="%Y-%m-%dT%H:%M:%S%z",
            )
        )
    root_logger.addHandler(handler)
