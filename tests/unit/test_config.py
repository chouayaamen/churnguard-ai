"""Tests for generation configuration loading and validation."""

from __future__ import annotations

from copy import deepcopy
from pathlib import Path
from typing import Any

import pytest
import yaml

from churnguard.config import ConfigError, GenerationConfig, load_generation_config
from churnguard.config.models import PROFILE_NAMES


@pytest.fixture
def base_data(project_root: Path) -> dict[str, Any]:
    """Raw repository generation config, loaded fresh for each test."""
    raw = yaml.safe_load((project_root / "config" / "generation.yaml").read_text(encoding="utf-8"))
    assert isinstance(raw, dict)
    return raw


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
    assert config.generation.daily_event_rate_per_active_account_mean == 7.0
    assert config.generation.churn_prevalence_60d_target == 0.045
    assert config.generation.behavior_model == "dynamic_latent_profiles"
    assert config.generation.churn_model == "probabilistic_hazard"
    assert set(config.generation.behavior.profiles) == set(PROFILE_NAMES)
    assert config.labels.interval == "(snapshot_date, snapshot_date + 60 days]"
    assert config.labels.censor_incomplete_future_window is True


def test_example_config_matches_active_config(project_root: Path) -> None:
    config_dir = project_root / "config"
    active_text = (config_dir / "generation.yaml").read_text(encoding="utf-8")
    example_text = (config_dir / "generation.example.yaml").read_text(encoding="utf-8")

    active_model = load_generation_config(config_dir / "generation.yaml")
    example_model = load_generation_config(config_dir / "generation.example.yaml")

    assert active_model == example_model
    assert active_text == example_text


def test_prototype_config_inherits_base_and_overrides_window(project_root: Path) -> None:
    base = load_generation_config(project_root / "config" / "generation.yaml")
    prototype = load_generation_config(project_root / "config" / "generation.prototype.yaml")

    assert prototype.seed == 42
    assert prototype.account_count == 500
    assert prototype.history_months == 6
    assert prototype.observation_start_date.isoformat() == "2023-01-01"
    assert prototype.observation_end_date.isoformat() == "2023-06-30"
    assert prototype.generation == base.generation
    assert prototype.business == base.business
    assert prototype.labels == base.labels


def test_calibration_config_overrides_only_account_count(project_root: Path) -> None:
    base = load_generation_config(project_root / "config" / "generation.yaml")
    calibration = load_generation_config(project_root / "config" / "generation.calibration.yaml")

    assert calibration.account_count == 800
    assert calibration.history_months == 24
    assert calibration.observation_start_date == base.observation_start_date
    assert calibration.observation_end_date == base.observation_end_date
    assert calibration.generation == base.generation
    assert calibration.business == base.business


def test_load_valid_config(tmp_path: Path, base_data: dict[str, Any]) -> None:
    base_data.update(
        {
            "account_count": 100,
            "history_months": 6,
            "observation_start_date": "2023-01-01",
            "observation_end_date": "2023-06-30",
        }
    )

    config = _load_valid(tmp_path, base_data)

    assert config.account_count == 100
    assert config.history_months == 6
    assert config.business.plans == ["starter", "professional", "enterprise"]


def test_base_merge_supports_nested_overrides(tmp_path: Path) -> None:
    base = {
        "seed": 1,
        "account_count": 20,
        "history_months": 2,
        "observation_start_date": "2023-01-01",
        "observation_end_date": "2023-02-28",
        "business": {
            "company_sizes": {
                "startup": 0.25,
                "small_business": 0.25,
                "medium_business": 0.25,
                "large_enterprise": 0.25,
            }
        },
        "extra": {"a": 1, "b": 2},
    }
    _write_yaml(tmp_path / "base.yaml", base)
    child = {"base": "base.yaml", "seed": 99, "extra": {"b": 7, "c": 3}}
    path = _write_yaml(tmp_path / "child.yaml", child)

    # Only test _resolve_base directly because the partial model is invalid.
    from churnguard.config.loader import _read_yaml_mapping, _resolve_base

    merged = _resolve_base(_read_yaml_mapping(path), path, depth=0)
    assert merged["seed"] == 99
    assert merged["extra"] == {"a": 1, "b": 7, "c": 3}
    assert merged["business"]["company_sizes"]["startup"] == 0.25


def test_base_merge_validation_errors(tmp_path: Path) -> None:
    missing_base = _write_yaml(tmp_path / "missing.yaml", {"base": "nope.yaml", "seed": 1})
    with pytest.raises(ConfigError, match="Cannot read generation config"):
        load_generation_config(missing_base)

    bad_base_type = _write_yaml(tmp_path / "bad.yaml", {"base": 123, "seed": 1})
    with pytest.raises(ConfigError, match="'base'"):
        load_generation_config(bad_base_type)


def test_missing_file_raises_config_error(tmp_path: Path) -> None:
    with pytest.raises(ConfigError, match="Cannot read generation config"):
        load_generation_config(tmp_path / "does_not_exist.yaml")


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


def test_unknown_keys_are_rejected(tmp_path: Path, base_data: dict[str, Any]) -> None:
    base_data["unexpected_key"] = 1
    with pytest.raises(ConfigError) as exc_info:
        _load_valid(tmp_path, base_data)
    assert "unexpected_key" in str(exc_info.value)

    data = deepcopy(base_data)
    del data["unexpected_key"]
    data["generation"]["behavior"]["profiles"]["onboarding"]["mystery"] = 1
    with pytest.raises(ConfigError) as exc_info:
        _load_valid(tmp_path, data)
    assert "mystery" in str(exc_info.value)


def test_company_sizes_validation(tmp_path: Path, base_data: dict[str, Any]) -> None:
    bad_sum = deepcopy(base_data)
    bad_sum["business"]["company_sizes"]["startup"] = 0.50
    with pytest.raises(ConfigError, match="must sum to 1.0"):
        _load_valid(tmp_path, bad_sum)

    missing = deepcopy(base_data)
    del missing["business"]["company_sizes"]["large_enterprise"]
    with pytest.raises(ConfigError, match="missing required keys"):
        _load_valid(tmp_path, missing)

    negative = deepcopy(base_data)
    negative["business"]["company_sizes"]["startup"] = -0.1
    negative["business"]["company_sizes"]["small_business"] = 0.6
    with pytest.raises(ConfigError, match="greater than or equal to 0"):
        _load_valid(tmp_path, negative)


def test_plan_and_billing_mixes_validation(tmp_path: Path, base_data: dict[str, Any]) -> None:
    bad_plan_mix = deepcopy(base_data)
    bad_plan_mix["business"]["plan_mix"]["startup"]["starter"] = 0.9
    with pytest.raises(ConfigError, match=r"plan_mix\[startup\]"):
        _load_valid(tmp_path, bad_plan_mix)

    missing_plan = deepcopy(base_data)
    del missing_plan["business"]["plan_mix"]["startup"]["enterprise"]
    with pytest.raises(ConfigError, match="plan_mix"):
        _load_valid(tmp_path, missing_plan)

    bad_cycle_mix = deepcopy(base_data)
    bad_cycle_mix["business"]["billing_cycle_mix"]["startup"]["monthly"] = 0.95
    with pytest.raises(ConfigError, match=r"billing_cycle_mix\[startup\]"):
        _load_valid(tmp_path, bad_cycle_mix)

    bad_range = deepcopy(base_data)
    bad_range["business"]["user_count_ranges"]["startup"] = [5, 2]
    with pytest.raises(ConfigError, match="user_count_ranges"):
        _load_valid(tmp_path, bad_range)


def test_industries_and_countries_validation(tmp_path: Path, base_data: dict[str, Any]) -> None:
    bad_industries = deepcopy(base_data)
    bad_industries["business"]["industries"]["technology"] = 0.9
    with pytest.raises(ConfigError, match="industries"):
        _load_valid(tmp_path, bad_industries)

    bad_country = deepcopy(base_data)
    bad_country["business"]["countries"] = {"usa": 1.0}
    with pytest.raises(ConfigError, match="countries"):
        _load_valid(tmp_path, bad_country)

    bad_acquisition = deepcopy(base_data)
    bad_acquisition["business"]["acquisition_month_multipliers"] = [1.0] * 11
    with pytest.raises(ConfigError):
        _load_valid(tmp_path, bad_acquisition)


@pytest.mark.parametrize(
    "plans",
    [
        ["starter", "professional"],
        ["starter", "starter", "enterprise"],
        ["starter", "professional", "enterprise", "custom"],
    ],
)
def test_plans_must_be_exactly_the_supported_set(
    tmp_path: Path, base_data: dict[str, Any], plans: list[str]
) -> None:
    base_data["business"]["plans"] = plans
    with pytest.raises(ConfigError):
        _load_valid(tmp_path, base_data)


def test_billing_cycles_must_be_monthly_and_annual(
    tmp_path: Path, base_data: dict[str, Any]
) -> None:
    base_data["business"]["billing_cycles"] = ["monthly"]
    with pytest.raises(ConfigError, match="billing_cycles"):
        _load_valid(tmp_path, base_data)


@pytest.mark.parametrize(
    ("field", "value"),
    [
        ("timezone", "America/New_York"),
        ("snapshot_frequency", "weekly"),
        ("prediction_horizon_days", 30),
    ],
)
def test_confirmed_structural_settings_cannot_be_changed(
    tmp_path: Path, base_data: dict[str, Any], field: str, value: Any
) -> None:
    base_data[field] = value
    with pytest.raises(ConfigError):
        _load_valid(tmp_path, base_data)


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
    tmp_path: Path, base_data: dict[str, Any], window: dict[str, str]
) -> None:
    base_data.update({"history_months": 6, **window})
    with pytest.raises(ConfigError):
        _load_valid(tmp_path, base_data)


def test_profile_parameters_validation(tmp_path: Path, base_data: dict[str, Any]) -> None:
    bad_mix = deepcopy(base_data)
    bad_mix["generation"]["behavior"]["profiles"]["onboarding"]["event_mix"]["login"] = 0.9
    with pytest.raises(ConfigError, match="event_mix"):
        _load_valid(tmp_path, bad_mix)

    missing_profile = deepcopy(base_data)
    del missing_profile["generation"]["behavior"]["profiles"]["declining"]
    with pytest.raises(ConfigError, match="profiles is missing required keys"):
        _load_valid(tmp_path, missing_profile)

    negative_multiplier = deepcopy(base_data)
    negative_multiplier["generation"]["behavior"]["profiles"]["stable_moderate"][
        "activity_multiplier"
    ] = 0.0
    with pytest.raises(ConfigError):
        _load_valid(tmp_path, negative_multiplier)


def test_profile_transition_rows_must_sum_to_one(tmp_path: Path, base_data: dict[str, Any]) -> None:
    base_data["generation"]["behavior"]["transitions"]["highly_engaged"]["highly_engaged"] = 0.9
    with pytest.raises(ConfigError, match=r"transitions\[highly_engaged\]"):
        _load_valid(tmp_path, base_data)


def test_reactivation_mix_must_sum_to_one(tmp_path: Path, base_data: dict[str, Any]) -> None:
    base_data["generation"]["behavior"]["reactivation_profile_mix"]["stable_moderate"] = 0.9
    with pytest.raises(ConfigError, match="reactivation_profile_mix"):
        _load_valid(tmp_path, base_data)


def test_generation_rates_and_models_validation(tmp_path: Path, base_data: dict[str, Any]) -> None:
    bad_rate = deepcopy(base_data)
    bad_rate["generation"]["daily_event_rate_per_active_account_mean"] = 0.0
    with pytest.raises(ConfigError, match="greater than 0"):
        _load_valid(tmp_path, bad_rate)

    bad_target = deepcopy(base_data)
    bad_target["generation"]["churn_prevalence_60d_target"] = 4.5
    with pytest.raises(ConfigError):
        _load_valid(tmp_path, bad_target)

    bad_behavior_model = deepcopy(base_data)
    bad_behavior_model["generation"]["behavior_model"] = "static_segments"
    with pytest.raises(ConfigError):
        _load_valid(tmp_path, bad_behavior_model)

    bad_churn_model = deepcopy(base_data)
    bad_churn_model["generation"]["churn_model"] = "deterministic_rule"
    with pytest.raises(ConfigError):
        _load_valid(tmp_path, bad_churn_model)


def test_churn_config_validation(tmp_path: Path, base_data: dict[str, Any]) -> None:
    bad_notice = deepcopy(base_data)
    bad_notice["generation"]["churn"]["annual_notice_max_days"] = 10
    with pytest.raises(ConfigError, match="annual_notice_max_days"):
        _load_valid(tmp_path, bad_notice)

    bad_revoke = deepcopy(base_data)
    bad_revoke["generation"]["churn"]["cancellation_revoke_probability"] = 1.5
    with pytest.raises(ConfigError):
        _load_valid(tmp_path, bad_revoke)

    missing_size = deepcopy(base_data)
    del missing_size["generation"]["churn"]["company_size_logit_adjustments"]["startup"]
    with pytest.raises(ConfigError, match="company_size_logit_adjustments"):
        _load_valid(tmp_path, missing_size)


def test_payments_dunning_window_validation(tmp_path: Path, base_data: dict[str, Any]) -> None:
    too_long = deepcopy(base_data)
    too_long["generation"]["payments"]["dunning_grace_days"] = 25
    with pytest.raises(ConfigError, match="must be <= 27"):
        _load_valid(tmp_path, too_long)

    retry_too_late = deepcopy(base_data)
    retry_too_late["generation"]["payments"]["retry_interval_days"] = 4
    with pytest.raises(ConfigError, match="strictly before the dunning deadline"):
        _load_valid(tmp_path, retry_too_late)

    bad_recovery = deepcopy(base_data)
    bad_recovery["generation"]["payments"]["retry_recovery_probabilities"] = [0.5, 1.2]
    with pytest.raises(ConfigError):
        _load_valid(tmp_path, bad_recovery)


def test_plan_changes_and_reactivation_validation(
    tmp_path: Path, base_data: dict[str, Any]
) -> None:
    bad_plan_changes = deepcopy(base_data)
    bad_plan_changes["generation"]["plan_changes"]["monthly"] = {
        "upgrade": 0.7,
        "downgrade": 0.5,
    }
    with pytest.raises(ConfigError, match="upgrade \\+ downgrade"):
        _load_valid(tmp_path, bad_plan_changes)

    bad_gap = deepcopy(base_data)
    bad_gap["generation"]["reactivation"] = {
        "probability": 0.1,
        "min_gap_days": 30,
        "max_gap_days": 10,
    }
    with pytest.raises(ConfigError, match="max_gap_days"):
        _load_valid(tmp_path, bad_gap)


def test_labels_policy_cannot_be_disabled(tmp_path: Path, base_data: dict[str, Any]) -> None:
    base_data["labels"]["censor_incomplete_future_window"] = False
    with pytest.raises(ConfigError):
        _load_valid(tmp_path, base_data)


def test_label_interval_is_fixed(tmp_path: Path, base_data: dict[str, Any]) -> None:
    base_data["labels"]["interval"] = "[snapshot_date, snapshot_date + 60 days]"
    with pytest.raises(ConfigError):
        _load_valid(tmp_path, base_data)


def test_negative_seed_is_rejected(tmp_path: Path, base_data: dict[str, Any]) -> None:
    base_data["seed"] = -1
    with pytest.raises(ConfigError, match="greater than or equal to 0"):
        _load_valid(tmp_path, base_data)
