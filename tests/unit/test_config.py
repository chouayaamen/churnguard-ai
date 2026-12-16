"""Tests for generation configuration loading and validation."""

from __future__ import annotations

from copy import deepcopy
from pathlib import Path
from typing import Any

import pytest
import yaml

from churnguard.config import ConfigError, GenerationConfig, load_generation_config


@pytest.fixture
def valid_config() -> dict[str, Any]:
    """A minimal valid generation configuration as plain Python data."""
    return {
        "seed": 42,
        "account_count": 100,
        "history_months": 6,
        "observation_start_date": "2023-01-01",
        "observation_end_date": "2023-06-30",
        "timezone": "UTC",
        "snapshot_frequency": "month_end",
        "prediction_horizon_days": 60,
        "business": {
            "company_sizes": {
                "startup": 0.25,
                "small_business": 0.25,
                "medium_business": 0.25,
                "large_enterprise": 0.25,
            },
            "plans": ["starter", "professional", "enterprise"],
            "billing_cycles": ["monthly", "annual"],
        },
        "generation": {
            "daily_event_rate_per_active_account_mean": None,
            "churn_prevalence_60d_target": None,
            "behavior_model": "dynamic_latent_profiles",
            "churn_model": "probabilistic_hazard",
            "batch_size": 1000,
        },
        "labels": {
            "interval": "(snapshot_date, snapshot_date + 60 days]",
            "censor_incomplete_future_window": True,
        },
    }


def _write_yaml(path: Path, data: dict[str, Any]) -> Path:
    path.write_text(yaml.safe_dump(data, sort_keys=False), encoding="utf-8")
    return path


def _load_valid(tmp_path: Path, data: dict[str, Any]) -> GenerationConfig:
    return load_generation_config(_write_yaml(tmp_path / "generation.yaml", data))


def test_repository_generation_config_is_valid(project_root: Path) -> None:
    config = load_generation_config(project_root / "config" / "generation.yaml")

    assert config.seed == 42
    assert config.account_count == 15_000
    assert config.history_months == 24
    assert config.observation_start_date.isoformat() == "2023-01-01"
    assert config.observation_end_date.isoformat() == "2024-12-31"
    assert config.timezone == "UTC"
    assert config.snapshot_frequency == "month_end"
    assert config.prediction_horizon_days == 60
    assert sum(config.business.company_sizes.values()) == pytest.approx(1.0)
    assert config.generation.behavior_model == "dynamic_latent_profiles"
    assert config.generation.churn_model == "probabilistic_hazard"
    assert config.generation.daily_event_rate_per_active_account_mean is None
    assert config.generation.churn_prevalence_60d_target is None
    assert config.labels.interval == "(snapshot_date, snapshot_date + 60 days]"
    assert config.labels.censor_incomplete_future_window is True


def test_example_config_matches_active_config(project_root: Path) -> None:
    config_dir = project_root / "config"
    active_text = (config_dir / "generation.yaml").read_text(encoding="utf-8")
    example_text = (config_dir / "generation.example.yaml").read_text(encoding="utf-8")

    active_model = load_generation_config(config_dir / "generation.yaml")
    example_model = load_generation_config(config_dir / "generation.example.yaml")

    assert active_model == example_model
    assert "null" in active_text
    assert "null" in example_text


def test_load_valid_config(tmp_path: Path, valid_config: dict[str, Any]) -> None:
    config = _load_valid(tmp_path, valid_config)

    assert config.account_count == 100
    assert config.history_months == 6
    assert config.business.plans == ["starter", "professional", "enterprise"]
    assert config.generation.batch_size == 1000


def test_defaults_are_applied(tmp_path: Path, valid_config: dict[str, Any]) -> None:
    data = deepcopy(valid_config)
    del data["generation"]
    del data["labels"]

    config = _load_valid(tmp_path, data)

    assert config.generation.behavior_model == "dynamic_latent_profiles"
    assert config.generation.churn_model == "probabilistic_hazard"
    assert config.generation.batch_size == 10_000
    assert config.labels.censor_incomplete_future_window is True


def test_missing_file_raises_config_error(tmp_path: Path) -> None:
    missing = tmp_path / "does_not_exist.yaml"

    with pytest.raises(ConfigError, match="Cannot read generation config"):
        load_generation_config(missing)


def test_invalid_yaml_raises_config_error(tmp_path: Path) -> None:
    path = tmp_path / "broken.yaml"
    path.write_text("seed: [unclosed\n", encoding="utf-8")

    with pytest.raises(ConfigError, match="Invalid YAML"):
        load_generation_config(path)


def test_non_mapping_yaml_raises_config_error(tmp_path: Path) -> None:
    path = tmp_path / "list.yaml"
    path.write_text("- seed\n- 42\n", encoding="utf-8")

    with pytest.raises(ConfigError, match="YAML mapping"):
        load_generation_config(path)


def test_unknown_top_level_key_is_rejected(tmp_path: Path, valid_config: dict[str, Any]) -> None:
    valid_config["unexpected_key"] = 1

    with pytest.raises(ConfigError, match="Invalid generation config") as exc_info:
        _load_valid(tmp_path, valid_config)

    assert "unexpected_key" in str(exc_info.value)


def test_company_sizes_must_sum_to_one(tmp_path: Path, valid_config: dict[str, Any]) -> None:
    valid_config["business"]["company_sizes"]["startup"] = 0.50

    with pytest.raises(ConfigError, match="must sum to 1.0"):
        _load_valid(tmp_path, valid_config)


def test_company_sizes_must_include_all_segments(
    tmp_path: Path, valid_config: dict[str, Any]
) -> None:
    del valid_config["business"]["company_sizes"]["large_enterprise"]

    with pytest.raises(ConfigError, match="missing required keys"):
        _load_valid(tmp_path, valid_config)


def test_negative_company_size_probability_is_rejected(
    tmp_path: Path, valid_config: dict[str, Any]
) -> None:
    valid_config["business"]["company_sizes"]["startup"] = -0.1
    valid_config["business"]["company_sizes"]["small_business"] = 0.6

    with pytest.raises(ConfigError, match="greater than or equal to 0"):
        _load_valid(tmp_path, valid_config)


@pytest.mark.parametrize(
    "plans",
    [
        ["starter", "professional"],
        ["starter", "starter", "enterprise"],
        ["starter", "professional", "enterprise", "custom"],
    ],
)
def test_plans_must_be_exactly_the_supported_set(
    tmp_path: Path, valid_config: dict[str, Any], plans: list[str]
) -> None:
    valid_config["business"]["plans"] = plans

    with pytest.raises(ConfigError):
        _load_valid(tmp_path, valid_config)


def test_billing_cycles_must_be_monthly_and_annual(
    tmp_path: Path, valid_config: dict[str, Any]
) -> None:
    valid_config["business"]["billing_cycles"] = ["monthly"]

    with pytest.raises(ConfigError, match="billing_cycles"):
        _load_valid(tmp_path, valid_config)


@pytest.mark.parametrize(
    ("field", "value"),
    [
        ("timezone", "America/New_York"),
        ("snapshot_frequency", "weekly"),
        ("prediction_horizon_days", 30),
    ],
)
def test_confirmed_structural_settings_cannot_be_changed(
    tmp_path: Path, valid_config: dict[str, Any], field: str, value: Any
) -> None:
    valid_config[field] = value

    with pytest.raises(ConfigError):
        _load_valid(tmp_path, valid_config)


@pytest.mark.parametrize(
    "window",
    [
        {"observation_start_date": "2023-01-02", "observation_end_date": "2023-06-30"},
        {"observation_start_date": "2023-01-01", "observation_end_date": "2023-06-29"},
        {"observation_start_date": "2023-01-01", "observation_end_date": "2023-05-31"},
        {"observation_start_date": "2023-07-01", "observation_end_date": "2023-06-30"},
    ],
)
def test_observation_window_must_be_whole_calendar_months_matching_history(
    tmp_path: Path, valid_config: dict[str, Any], window: dict[str, str]
) -> None:
    valid_config.update(window)

    with pytest.raises(ConfigError):
        _load_valid(tmp_path, valid_config)


def test_generation_parameters_accept_null_or_positive_values(
    tmp_path: Path, valid_config: dict[str, Any]
) -> None:
    valid_config["generation"]["daily_event_rate_per_active_account_mean"] = 0.0

    with pytest.raises(ConfigError, match="greater than 0"):
        _load_valid(tmp_path, valid_config)

    valid_config["generation"]["daily_event_rate_per_active_account_mean"] = 6.5
    valid_config["generation"]["churn_prevalence_60d_target"] = 0.045
    config = _load_valid(tmp_path, valid_config)

    assert config.generation.daily_event_rate_per_active_account_mean == 6.5
    assert config.generation.churn_prevalence_60d_target == 0.045


def test_churn_prevalence_must_be_a_probability(
    tmp_path: Path, valid_config: dict[str, Any]
) -> None:
    valid_config["generation"]["churn_prevalence_60d_target"] = 4.5

    with pytest.raises(ConfigError):
        _load_valid(tmp_path, valid_config)


def test_labels_policy_cannot_be_disabled(tmp_path: Path, valid_config: dict[str, Any]) -> None:
    valid_config["labels"]["censor_incomplete_future_window"] = False

    with pytest.raises(ConfigError):
        _load_valid(tmp_path, valid_config)


def test_label_interval_is_fixed(tmp_path: Path, valid_config: dict[str, Any]) -> None:
    valid_config["labels"]["interval"] = "[snapshot_date, snapshot_date + 60 days]"

    with pytest.raises(ConfigError):
        _load_valid(tmp_path, valid_config)


def test_negative_seed_is_rejected(tmp_path: Path, valid_config: dict[str, Any]) -> None:
    valid_config["seed"] = -1

    with pytest.raises(ConfigError, match="greater than or equal to 0"):
        _load_valid(tmp_path, valid_config)
