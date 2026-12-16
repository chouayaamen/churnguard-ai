"""Typed models for the synthetic-data generation configuration.

The YAML file in ``config/generation.yaml`` is the single source of truth for
reproducible data generation settings. Unknown keys are rejected so that typos
fail loudly instead of silently changing a simulation run.
"""

from __future__ import annotations

import math
from collections.abc import Iterable
from datetime import date, timedelta
from typing import Annotated, Literal, Self, get_args

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

CompanySize = Literal["startup", "small_business", "medium_business", "large_enterprise"]
PlanCode = Literal["starter", "professional", "enterprise"]
BillingCycle = Literal["monthly", "annual"]
BehaviorModel = Literal["dynamic_latent_profiles"]
ChurnModel = Literal["probabilistic_hazard"]
ActivityEventType = Literal[
    "login",
    "dashboard_viewed",
    "dashboard_created",
    "report_generated",
    "report_exported",
    "kpi_viewed",
    "data_source_connected",
    "collaboration_action",
]
ProfileName = Literal[
    "onboarding",
    "highly_engaged",
    "stable_moderate",
    "low_adoption",
    "declining",
    "expanding",
    "support_friction",
]

COMPANY_SIZES: frozenset[str] = frozenset(get_args(CompanySize))
PLAN_CODES: frozenset[str] = frozenset(get_args(PlanCode))
BILLING_CYCLES: frozenset[str] = frozenset(get_args(BillingCycle))
ACTIVITY_EVENT_TYPES: frozenset[str] = frozenset(get_args(ActivityEventType))
PROFILE_NAMES: frozenset[str] = frozenset(get_args(ProfileName))

PROBABILITY_SUM_TOLERANCE = 1e-6

Probability = Annotated[float, Field(ge=0.0, le=1.0)]
PositiveFloat = Annotated[float, Field(gt=0.0)]
LogitAdjustment = Annotated[float, Field(ge=-5.0, le=5.0)]


def _check_company_size_keys(keys: Iterable[str], field_name: str) -> None:
    missing = COMPANY_SIZES - set(keys)
    if missing:
        raise ValueError(f"{field_name} is missing required keys: {sorted(missing)}")


def _check_sum_to_one(value: dict[str, float], field_name: str) -> None:
    total = sum(value.values())
    if not math.isclose(total, 1.0, rel_tol=0.0, abs_tol=PROBABILITY_SUM_TOLERANCE):
        raise ValueError(f"{field_name} probabilities must sum to 1.0 (got {total:.6f})")


class BusinessConfig(BaseModel):
    """Business population settings: sizes, plans, billing, industries, countries."""

    model_config = ConfigDict(extra="forbid")

    company_sizes: dict[CompanySize, Probability]
    plans: list[PlanCode]
    billing_cycles: list[BillingCycle]

    industries: dict[str, Probability]
    countries: dict[str, Probability]
    plan_mix: dict[CompanySize, dict[PlanCode, Probability]]
    billing_cycle_mix: dict[CompanySize, dict[BillingCycle, Probability]]
    user_count_ranges: dict[CompanySize, tuple[int, int]]
    acquisition_month_multipliers: list[PositiveFloat] = Field(min_length=12, max_length=12)

    @field_validator("company_sizes")
    @classmethod
    def _validate_company_sizes(cls, value: dict[str, float]) -> dict[str, float]:
        _check_company_size_keys(value.keys(), "company_sizes")
        _check_sum_to_one(value, "company_sizes")
        return value

    @field_validator("plans")
    @classmethod
    def _validate_plans(cls, value: list[str]) -> list[str]:
        if len(value) != len(set(value)):
            raise ValueError("plans must not contain duplicates")
        if set(value) != PLAN_CODES:
            raise ValueError(f"plans must list exactly {sorted(PLAN_CODES)}")
        return value

    @field_validator("billing_cycles")
    @classmethod
    def _validate_billing_cycles(cls, value: list[str]) -> list[str]:
        if len(value) != len(set(value)):
            raise ValueError("billing_cycles must not contain duplicates")
        if set(value) != BILLING_CYCLES:
            raise ValueError(f"billing_cycles must list exactly {sorted(BILLING_CYCLES)}")
        return value

    @field_validator("industries")
    @classmethod
    def _validate_industries(cls, value: dict[str, float]) -> dict[str, float]:
        if not value:
            raise ValueError("industries must not be empty")
        _check_sum_to_one(value, "industries")
        return value

    @field_validator("countries")
    @classmethod
    def _validate_countries(cls, value: dict[str, float]) -> dict[str, float]:
        if not value:
            raise ValueError("countries must not be empty")
        bad = [code for code in value if len(code) != 2 or not code.isalpha() or not code.isupper()]
        if bad:
            raise ValueError(f"countries keys must be 2-letter uppercase ISO codes (got {bad})")
        _check_sum_to_one(value, "countries")
        return value

    @field_validator("plan_mix")
    @classmethod
    def _validate_plan_mix(cls, value: dict[str, dict[str, float]]) -> dict[str, dict[str, float]]:
        _check_company_size_keys(value.keys(), "plan_mix")
        for size, mix in value.items():
            if set(mix) != PLAN_CODES:
                raise ValueError(f"plan_mix[{size}] must list exactly {sorted(PLAN_CODES)}")
            _check_sum_to_one(mix, f"plan_mix[{size}]")
        return value

    @field_validator("billing_cycle_mix")
    @classmethod
    def _validate_billing_cycle_mix(
        cls, value: dict[str, dict[str, float]]
    ) -> dict[str, dict[str, float]]:
        _check_company_size_keys(value.keys(), "billing_cycle_mix")
        for size, mix in value.items():
            if set(mix) != BILLING_CYCLES:
                raise ValueError(
                    f"billing_cycle_mix[{size}] must list exactly {sorted(BILLING_CYCLES)}"
                )
            _check_sum_to_one(mix, f"billing_cycle_mix[{size}]")
        return value

    @field_validator("user_count_ranges")
    @classmethod
    def _validate_user_count_ranges(
        cls, value: dict[str, tuple[int, int]]
    ) -> dict[str, tuple[int, int]]:
        _check_company_size_keys(value.keys(), "user_count_ranges")
        for size, bounds in value.items():
            low, high = bounds
            if low < 1 or high < low:
                raise ValueError(
                    f"user_count_ranges[{size}] must satisfy 1 <= min <= max (got {bounds})"
                )
        return value


class ProfileParams(BaseModel):
    """Parameters of one latent behavioral profile."""

    model_config = ConfigDict(extra="forbid")

    activity_multiplier: float = Field(gt=0.0, le=10.0)
    log_engagement_trend_per_day: float = Field(ge=-0.05, le=0.05)
    support_ticket_probability_per_day: float = Field(ge=0.0, le=1.0)
    payment_failure_multiplier: float = Field(gt=0.0, le=20.0)
    churn_logit_offset: float = Field(ge=-10.0, le=10.0)
    event_mix: dict[ActivityEventType, Probability]

    @field_validator("event_mix")
    @classmethod
    def _validate_event_mix(cls, value: dict[str, float]) -> dict[str, float]:
        missing = ACTIVITY_EVENT_TYPES - set(value)
        if missing:
            raise ValueError(f"event_mix is missing required keys: {sorted(missing)}")
        _check_sum_to_one(value, "event_mix")
        return value


class BehaviorConfig(BaseModel):
    """Dynamic latent behavior-profile model parameters."""

    model_config = ConfigDict(extra="forbid")

    profile_review_interval_days: int = Field(ge=7, le=90)
    daily_log_engagement_sigma: float = Field(gt=0.0, le=2.0)
    daily_log_engagement_autocorrelation: float = Field(ge=0.0, lt=1.0)
    account_activity_log_sigma: float = Field(ge=0.0, le=1.5)
    min_activity_multiplier: float = Field(gt=0.0, lt=1.0)
    max_activity_multiplier: float = Field(gt=1.0, le=10.0)

    new_account_profile: ProfileName
    reactivation_profile_mix: dict[ProfileName, Probability]

    profiles: dict[ProfileName, ProfileParams]
    transitions: dict[ProfileName, dict[ProfileName, Probability]]

    weekday_event_multipliers: list[PositiveFloat] = Field(min_length=7, max_length=7)
    month_event_multipliers: list[PositiveFloat] = Field(min_length=12, max_length=12)

    @field_validator("reactivation_profile_mix")
    @classmethod
    def _validate_reactivation_mix(cls, value: dict[str, float]) -> dict[str, float]:
        if not value:
            raise ValueError("reactivation_profile_mix must not be empty")
        _check_sum_to_one(value, "reactivation_profile_mix")
        return value

    @field_validator("profiles")
    @classmethod
    def _validate_profiles(cls, value: dict[str, ProfileParams]) -> dict[str, ProfileParams]:
        missing = PROFILE_NAMES - set(value)
        if missing:
            raise ValueError(f"profiles is missing required keys: {sorted(missing)}")
        return value

    @field_validator("transitions")
    @classmethod
    def _validate_transitions(
        cls, value: dict[str, dict[str, float]]
    ) -> dict[str, dict[str, float]]:
        missing = PROFILE_NAMES - set(value)
        if missing:
            raise ValueError(f"transitions is missing required rows: {sorted(missing)}")
        for source, row in value.items():
            _check_sum_to_one(row, f"transitions[{source}]")
        return value


class ChurnConfig(BaseModel):
    """Probabilistic voluntary-churn hazard parameters."""

    model_config = ConfigDict(extra="forbid")

    voluntary_logit_intercept: float = Field(ge=-15.0, le=15.0)
    beta_engagement_decline: float = Field(ge=0.0, le=10.0)
    beta_support_tickets_30d: float = Field(ge=0.0, le=5.0)
    beta_high_priority_tickets_30d: float = Field(ge=0.0, le=5.0)
    beta_failed_payments_current: float = Field(ge=0.0, le=5.0)
    beta_new_account: float = Field(ge=-5.0, le=5.0)
    new_account_tenure_days: int = Field(ge=1, le=365)
    beta_annual_renewal: float = Field(ge=-5.0, le=8.0)
    logit_noise_sigma: float = Field(ge=0.0, le=3.0)

    plan_logit_adjustments: dict[PlanCode, LogitAdjustment]
    company_size_logit_adjustments: dict[CompanySize, LogitAdjustment]

    cancellation_revoke_probability: Probability
    monthly_notice_max_days: int = Field(ge=1, le=27)
    annual_notice_min_days: int = Field(ge=1, le=120)
    annual_notice_max_days: int = Field(ge=1, le=180)

    @field_validator("plan_logit_adjustments")
    @classmethod
    def _validate_plan_adjustments(cls, value: dict[str, float]) -> dict[str, float]:
        missing = PLAN_CODES - set(value)
        if missing:
            raise ValueError(f"plan_logit_adjustments is missing keys: {sorted(missing)}")
        return value

    @field_validator("company_size_logit_adjustments")
    @classmethod
    def _validate_size_adjustments(cls, value: dict[str, float]) -> dict[str, float]:
        _check_company_size_keys(value.keys(), "company_size_logit_adjustments")
        return value

    @model_validator(mode="after")
    def _validate_notice_windows(self) -> Self:
        if self.annual_notice_max_days < self.annual_notice_min_days:
            raise ValueError("annual_notice_max_days must be >= annual_notice_min_days")
        return self


class PaymentsConfig(BaseModel):
    """Invoice payment, retry, and dunning parameters."""

    model_config = ConfigDict(extra="forbid")

    due_days_after_invoice: int = Field(ge=0, le=30)
    base_failure_probability: float = Field(gt=0.0, lt=0.9)
    account_friction_sigma: float = Field(ge=0.0, le=2.0)
    dunning_grace_days: int = Field(ge=1, le=60)
    retry_interval_days: int = Field(ge=1, le=14)
    retry_recovery_probabilities: list[Probability] = Field(min_length=1, max_length=10)

    @model_validator(mode="after")
    def _validate_dunning_window(self) -> Self:
        if self.due_days_after_invoice + self.dunning_grace_days > 27:
            raise ValueError(
                "due_days_after_invoice + dunning_grace_days must be <= 27 so dunning "
                "exhaustion always falls inside the shortest monthly billing period"
            )
        if len(self.retry_recovery_probabilities) * self.retry_interval_days >= (
            self.dunning_grace_days
        ):
            raise ValueError(
                "retries must occur strictly before the dunning deadline: "
                "len(retry_recovery_probabilities) * retry_interval_days < dunning_grace_days"
            )
        return self


class ReactivationConfig(BaseModel):
    """Win-back / reactivation parameters."""

    model_config = ConfigDict(extra="forbid")

    probability: Probability
    min_gap_days: int = Field(ge=1)
    max_gap_days: int = Field(ge=1)

    @model_validator(mode="after")
    def _validate_gap(self) -> Self:
        if self.max_gap_days < self.min_gap_days:
            raise ValueError("max_gap_days must be >= min_gap_days")
        return self


class PlanChangeProbabilities(BaseModel):
    """Upgrade/downgrade probabilities at a renewal boundary."""

    model_config = ConfigDict(extra="forbid")

    upgrade: Probability
    downgrade: Probability

    @model_validator(mode="after")
    def _validate_total(self) -> Self:
        if self.upgrade + self.downgrade > 1.0 + PROBABILITY_SUM_TOLERANCE:
            raise ValueError("upgrade + downgrade probabilities must be <= 1.0")
        return self


class PlanChangesConfig(BaseModel):
    """Plan change probabilities per billing cycle."""

    model_config = ConfigDict(extra="forbid")

    monthly: PlanChangeProbabilities
    annual: PlanChangeProbabilities


class GenerationParameters(BaseModel):
    """Generation model parameters (calibrated by the Phase 3 prototype)."""

    model_config = ConfigDict(extra="forbid")

    # Baseline Poisson rate per active account-day at intensity 1.0 and neutral
    # calendar multipliers. Observed mean after profile/seasonality is reported.
    daily_event_rate_per_active_account_mean: float = Field(gt=0.0, le=100.0)
    churn_prevalence_60d_target: float = Field(gt=0.0, lt=1.0)
    behavior_model: BehaviorModel
    churn_model: ChurnModel
    batch_size: int = Field(default=10_000, ge=1)

    behavior: BehaviorConfig
    churn: ChurnConfig
    payments: PaymentsConfig
    reactivation: ReactivationConfig
    plan_changes: PlanChangesConfig


class LabelConfig(BaseModel):
    """Approved 60-day label interval and right-censoring policy."""

    model_config = ConfigDict(extra="forbid")

    interval: Literal["(snapshot_date, snapshot_date + 60 days]"] = (
        "(snapshot_date, snapshot_date + 60 days]"
    )
    censor_incomplete_future_window: Literal[True] = True


class GenerationConfig(BaseModel):
    """Complete validated generation configuration."""

    model_config = ConfigDict(extra="forbid")

    seed: int = Field(default=42, ge=0)
    account_count: int = Field(default=15_000, ge=1)
    history_months: int = Field(default=24, ge=1, le=60)
    observation_start_date: date = date(2023, 1, 1)
    observation_end_date: date = date(2024, 12, 31)
    timezone: Literal["UTC"] = "UTC"
    snapshot_frequency: Literal["month_end"] = "month_end"
    prediction_horizon_days: Literal[60] = 60

    business: BusinessConfig
    generation: GenerationParameters
    labels: LabelConfig = Field(default_factory=LabelConfig)

    @model_validator(mode="after")
    def _validate_observation_window(self) -> Self:
        start = self.observation_start_date
        end = self.observation_end_date
        if start.day != 1:
            raise ValueError("observation_start_date must be the first day of a calendar month")
        if (end + timedelta(days=1)).day != 1:
            raise ValueError("observation_end_date must be the last day of a calendar month")
        months = (end.year - start.year) * 12 + (end.month - start.month) + 1
        if months != self.history_months:
            raise ValueError(
                "observation window spans "
                f"{months} calendar months but history_months is {self.history_months}"
            )
        return self
