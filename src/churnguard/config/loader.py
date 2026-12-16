"""YAML loader for the generation configuration."""

from __future__ import annotations

from pathlib import Path
from typing import Any

import yaml
from pydantic import ValidationError

from churnguard.config.models import GenerationConfig

DEFAULT_GENERATION_CONFIG_PATH = Path("config/generation.yaml")


class ConfigError(ValueError):
    """Raised when a configuration file is missing, malformed, or invalid."""


def load_generation_config(path: str | Path = DEFAULT_GENERATION_CONFIG_PATH) -> GenerationConfig:
    """Load and validate a generation configuration YAML file.

    Args:
        path: Path to the YAML file. Relative paths are resolved from the
            current working directory.

    Returns:
        A validated :class:`GenerationConfig`.

    Raises:
        ConfigError: If the file cannot be read, is not valid YAML, or fails
            schema validation. The message names the file and the problem.
    """
    config_path = Path(path)
    try:
        raw_text = config_path.read_text(encoding="utf-8")
    except OSError as exc:
        raise ConfigError(f"Cannot read generation config '{config_path}': {exc}") from exc

    try:
        raw_data: Any = yaml.safe_load(raw_text)
    except yaml.YAMLError as exc:
        raise ConfigError(f"Invalid YAML in generation config '{config_path}': {exc}") from exc

    if not isinstance(raw_data, dict):
        raise ConfigError(
            f"Generation config '{config_path}' must contain a YAML mapping at the top level"
        )

    try:
        return GenerationConfig.model_validate(raw_data)
    except ValidationError as exc:
        raise ConfigError(f"Invalid generation config '{config_path}':\n{exc}") from exc
