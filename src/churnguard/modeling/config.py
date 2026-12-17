"""Configuration for model training, thresholding, and reporting."""

from __future__ import annotations

from pathlib import Path
from typing import Any

import yaml
from pydantic import BaseModel, ConfigDict, Field, ValidationError

DEFAULT_MODELING_CONFIG_PATH = Path("config/modeling.yaml")


class ModelingConfigError(ValueError):
    """Raised when the modeling configuration cannot be loaded or validated."""


class ThresholdPolicy(BaseModel):
    """Illustrative business costs used to pick the contact threshold on validation."""

    model_config = ConfigDict(extra="forbid")

    cost_false_negative: float = Field(gt=0.0)
    cost_false_positive: float = Field(ge=0.0)
    contact_capacity_fraction: float = Field(gt=0.0, le=1.0)
    medium_band_quantile: float = Field(gt=0.0, lt=1.0)


class LogisticParams(BaseModel):
    model_config = ConfigDict(extra="forbid")

    C: float = Field(gt=0.0)
    max_iter: int = Field(ge=100, le=10_000)


class HistGradientBoostingParams(BaseModel):
    model_config = ConfigDict(extra="forbid")

    max_iter: int = Field(ge=10, le=2_000)
    learning_rate: float = Field(gt=0.0, le=1.0)
    max_leaf_nodes: int = Field(ge=2, le=255)
    min_samples_leaf: int = Field(ge=5, le=10_000)
    l2_regularization: float = Field(ge=0.0, le=100.0)


class ModelingConfig(BaseModel):
    """Complete modeling configuration."""

    model_config = ConfigDict(extra="forbid")

    random_seed: int = Field(default=42, ge=0)
    output_dataset_dir: str = "data/processed"
    artifact_dir: str = "models"
    report_path: str = "reports/modeling_report.json"
    report_markdown_path: str = "docs/PHASE7_MODELING_REPORT.md"
    threshold_policy: ThresholdPolicy
    logistic: LogisticParams
    hist_gradient_boosting: HistGradientBoostingParams
    top_k_fraction: float = Field(default=0.05, gt=0.0, le=1.0)


def load_modeling_config(path: str | Path = DEFAULT_MODELING_CONFIG_PATH) -> ModelingConfig:
    """Load and validate ``config/modeling.yaml``."""
    config_path = Path(path)
    try:
        raw: Any = yaml.safe_load(config_path.read_text(encoding="utf-8"))
    except OSError as exc:
        raise ModelingConfigError(f"Cannot read modeling config '{config_path}': {exc}") from exc
    except yaml.YAMLError as exc:
        raise ModelingConfigError(
            f"Invalid YAML in modeling config '{config_path}': {exc}"
        ) from exc
    if not isinstance(raw, dict):
        raise ModelingConfigError(f"Modeling config '{config_path}' must be a YAML mapping")
    try:
        return ModelingConfig.model_validate(raw)
    except ValidationError as exc:
        raise ModelingConfigError(f"Invalid modeling config '{config_path}':\n{exc}") from exc
