"""Typed models for the synthetic-data generation configuration.

The YAML file in ``config/generation.yaml`` is the single source of truth for
reproducible data generation settings. Unknown keys are rejected so that typos
fail loudly instead of silently changing a simulation run.
"""

from __future__ import annotations

import math
from datetime import date, timedelta
from typing import Annotated, Literal, Self, get_args

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

CompanySize = Literal["startup", "small_business", "medium_business", "large_enterprise"]
PlanCode = Literal["starter", "professional", "enterprise"]
BillingCycle = Literal["monthly", "annual"]
BehaviorModel = Literal["dynamic_latent_profiles"]
ChurnModel = Literal["probabilistic_hazard"]

COMPANY_SIZES: frozenset[str] = frozenset(get_args(CompanySize))
PLAN_CODES: frozenset[str] = frozenset(get_args(PlanCode))
BILLING_CYCLES: frozenset[str] = frozenset(get_args(BillingCycle))

PROBABILITY_SUM_TOLERANCE = 1e-6

Probability = Annotated[float, Field(ge=0.0, le=1.0)]


class BusinessConfig(BaseModel):
    """Business population settings: company sizes, plans, and billing cycles."""

    model_config = ConfigDict(extra="forbid")

    company_sizes: dict[CompanySize, Probability]
    plans: list[PlanCode]
    billing_cycles: list[BillingCycle]

    @field_validator("company_sizes")
    @classmethod
    def _validate_company_sizes(cls, value: dict[str, float]) -> dict[str, float]:
        missing = COMPANY_SIZES - set(value)
        if missing:
            raise ValueError(f"company_sizes is missing required keys: {sorted(missing)}")
        total = sum(value.values())
        if not math.isclose(total, 1.0, rel_tol=0.0, abs_tol=PROBABILITY_SUM_TOLERANCE):
            raise ValueError(f"company_sizes probabilities must sum to 1.0 (got {total:.6f})")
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


class GenerationParameters(BaseModel):
    """Generation knobs that are calibrated during the Phase 3 prototype."""

    model_config = ConfigDict(extra="forbid")

    daily_event_rate_per_active_account_mean: float | None = Field(default=None, gt=0.0)
    churn_prevalence_60d_target: float | None = Field(default=None, gt=0.0, lt=1.0)
    behavior_model: BehaviorModel = "dynamic_latent_profiles"
    churn_model: ChurnModel = "probabilistic_hazard"
    batch_size: int = Field(default=10_000, ge=1)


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
    generation: GenerationParameters = Field(default_factory=GenerationParameters)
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
