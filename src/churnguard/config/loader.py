"""YAML loader for the generation configuration."""

from __future__ import annotations

from pathlib import Path
from typing import Any

import yaml
from pydantic import ValidationError

from churnguard.config.models import GenerationConfig

DEFAULT_GENERATION_CONFIG_PATH = Path("config/generation.yaml")
_MAX_BASE_DEPTH = 5


class ConfigError(ValueError):
    """Raised when a configuration file is missing, malformed, or invalid."""


def _read_yaml_mapping(config_path: Path) -> dict[str, Any]:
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
    return raw_data


def _deep_merge(base: dict[str, Any], override: dict[str, Any]) -> dict[str, Any]:
    merged = dict(base)
    for key, value in override.items():
        if isinstance(value, dict) and isinstance(merged.get(key), dict):
            merged[key] = _deep_merge(merged[key], value)
        else:
            merged[key] = value
    return merged


def _resolve_base(raw_data: dict[str, Any], config_path: Path, depth: int) -> dict[str, Any]:
    base_name = raw_data.get("base")
    if base_name is None:
        return raw_data
    if depth >= _MAX_BASE_DEPTH:
        raise ConfigError(f"Generation config '{config_path}' exceeds max base nesting depth")
    if not isinstance(base_name, str) or not base_name:
        raise ConfigError(f"'base' in '{config_path}' must be a non-empty file path string")
    base_path = (config_path.parent / base_name).resolve()
    base_raw = _resolve_base(_read_yaml_mapping(base_path), base_path, depth + 1)
    overrides = {key: value for key, value in raw_data.items() if key != "base"}
    return _deep_merge(base_raw, overrides)


def load_generation_config(path: str | Path = DEFAULT_GENERATION_CONFIG_PATH) -> GenerationConfig:
    """Load and validate a generation configuration YAML file.

    A config may declare ``base: generation.yaml`` to inherit another YAML file
    in the same directory and override only selected keys (deep-merged maps,
    replaced scalars/lists). This keeps the short prototype config in sync with
    the full-run config.

    Args:
        path: Path to the YAML file. Relative paths are resolved from the
            current working directory.

    Returns:
        A validated :class:`GenerationConfig`.

    Raises:
        ConfigError: If a file cannot be read, is not valid YAML, has a bad
            ``base`` reference, or fails schema validation.
    """
    config_path = Path(path)
    raw_data = _resolve_base(_read_yaml_mapping(config_path), config_path, depth=0)

    try:
        return GenerationConfig.model_validate(raw_data)
    except ValidationError as exc:
        raise ConfigError(f"Invalid generation config '{config_path}':\n{exc}") from exc
