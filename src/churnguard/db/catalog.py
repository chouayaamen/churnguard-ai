"""Plan catalog and price book models (``config/catalog.yaml``).

The catalog is configuration, not application logic: plans, limits, features,
and effective-dated prices are seeded into ``core.plans`` and
``core.plan_prices`` so pricing stays configurable and auditable.
"""

from __future__ import annotations

from datetime import date
from decimal import ROUND_HALF_UP, Decimal
from pathlib import Path
from typing import Annotated, Any, Literal, Self

import yaml
from pydantic import BaseModel, ConfigDict, Field, ValidationError, field_validator, model_validator

BillingCycle = Literal["monthly", "annual"]

PriceAmount = Annotated[Decimal, Field(gt=0, max_digits=12, decimal_places=2)]

CENT = Decimal("0.01")


class CatalogConfigError(ValueError):
    """Raised when the catalog configuration file is missing or invalid."""


class CatalogPrice(BaseModel):
    """One effective-dated price for a plan and billing cycle."""

    model_config = ConfigDict(extra="forbid")

    billing_cycle: BillingCycle
    amount: PriceAmount
    effective_from: date
    effective_to: date | None = None

    @model_validator(mode="after")
    def _validate_effective_range(self) -> Self:
        if self.effective_to is not None and self.effective_to <= self.effective_from:
            raise ValueError("effective_to must be later than effective_from")
        return self

    @property
    def billing_period_months(self) -> int:
        """Number of months covered by one charge at this price."""
        return 1 if self.billing_cycle == "monthly" else 12

    @property
    def monthly_recurring_revenue(self) -> Decimal:
        """Monthly recurring revenue normalized to two decimals (half-up)."""
        monthly = self.amount / Decimal(self.billing_period_months)
        return monthly.quantize(CENT, rounding=ROUND_HALF_UP)


class CatalogPlan(BaseModel):
    """A plan in the catalog with its complete price history."""

    model_config = ConfigDict(extra="forbid")

    plan_code: str = Field(min_length=1, max_length=30, pattern=r"^[a-z][a-z0-9_]*$")
    plan_name: str = Field(min_length=1, max_length=50)
    max_users: int | None = Field(default=None, gt=0)
    features: dict[str, Any] = Field(default_factory=dict)
    prices: list[CatalogPrice] = Field(min_length=2)

    @field_validator("prices")
    @classmethod
    def _validate_prices(cls, value: list[CatalogPrice]) -> list[CatalogPrice]:
        cycles = {price.billing_cycle for price in value}
        if cycles != {"monthly", "annual"}:
            raise ValueError("prices must include both monthly and annual billing cycles")

        seen: set[tuple[str, date]] = set()
        for price in value:
            key = (price.billing_cycle, price.effective_from)
            if key in seen:
                raise ValueError(
                    "duplicate price for billing_cycle "
                    f"'{price.billing_cycle}' effective from {price.effective_from}"
                )
            seen.add(key)

        by_cycle: dict[str, list[CatalogPrice]] = {}
        for price in value:
            by_cycle.setdefault(price.billing_cycle, []).append(price)
        for cycle, cycle_prices in by_cycle.items():
            ordered = sorted(cycle_prices, key=lambda item: item.effective_from)
            for previous, current in zip(ordered, ordered[1:], strict=False):
                if previous.effective_to is None or previous.effective_to > current.effective_from:
                    raise ValueError(
                        f"overlapping {cycle} prices: {previous.effective_from} range overlaps "
                        f"a price starting {current.effective_from}"
                    )
        return value


class CatalogConfig(BaseModel):
    """Validated plan catalog and price book."""

    model_config = ConfigDict(extra="forbid")

    currency: Literal["USD"] = "USD"
    plans: list[CatalogPlan] = Field(min_length=1)

    @field_validator("plans")
    @classmethod
    def _validate_unique_plan_codes(cls, value: list[CatalogPlan]) -> list[CatalogPlan]:
        codes = [plan.plan_code for plan in value]
        duplicates = sorted({code for code in codes if codes.count(code) > 1})
        if duplicates:
            raise ValueError(f"duplicate plan_code values: {duplicates}")
        return value


def load_catalog_config(path: str | Path = Path("config/catalog.yaml")) -> CatalogConfig:
    """Load and validate the plan catalog YAML file.

    Args:
        path: Path to the catalog YAML file.

    Returns:
        A validated :class:`CatalogConfig`.

    Raises:
        CatalogConfigError: If the file cannot be read, is malformed YAML, or
            fails schema validation.
    """
    catalog_path = Path(path)
    try:
        raw_text = catalog_path.read_text(encoding="utf-8")
    except OSError as exc:
        raise CatalogConfigError(f"Cannot read catalog config '{catalog_path}': {exc}") from exc

    try:
        raw_data: Any = yaml.safe_load(raw_text)
    except yaml.YAMLError as exc:
        raise CatalogConfigError(f"Invalid YAML in catalog config '{catalog_path}': {exc}") from exc

    if not isinstance(raw_data, dict):
        raise CatalogConfigError(
            f"Catalog config '{catalog_path}' must contain a YAML mapping at the top level"
        )

    try:
        return CatalogConfig.model_validate(raw_data)
    except ValidationError as exc:
        raise CatalogConfigError(f"Invalid catalog config '{catalog_path}':\n{exc}") from exc
