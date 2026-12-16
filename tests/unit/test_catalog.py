"""Unit tests for the plan catalog and price book configuration."""

from __future__ import annotations

from copy import deepcopy
from datetime import date
from decimal import Decimal
from pathlib import Path
from typing import Any

import pytest
import yaml

from churnguard.db.catalog import (
    CatalogConfig,
    CatalogConfigError,
    CatalogPrice,
    load_catalog_config,
)


@pytest.fixture
def catalog_data(project_root: Path) -> dict[str, Any]:
    raw = yaml.safe_load((project_root / "config" / "catalog.yaml").read_text(encoding="utf-8"))
    assert isinstance(raw, dict)
    return raw


def _load_mutated(tmp_path: Path, data: dict[str, Any]) -> CatalogConfig:
    path = tmp_path / "catalog.yaml"
    path.write_text(yaml.safe_dump(data, sort_keys=False), encoding="utf-8")
    return load_catalog_config(path)


def test_repository_catalog_is_valid(project_root: Path) -> None:
    catalog = load_catalog_config(project_root / "config" / "catalog.yaml")

    assert catalog.currency == "USD"
    assert [plan.plan_code for plan in catalog.plans] == [
        "starter",
        "professional",
        "enterprise",
    ]
    assert sum(len(plan.prices) for plan in catalog.plans) == 6

    mrr = {
        (plan.plan_code, price.billing_cycle): price.monthly_recurring_revenue
        for plan in catalog.plans
        for price in plan.prices
    }
    assert mrr == {
        ("starter", "monthly"): Decimal("49.00"),
        ("starter", "annual"): Decimal("40.83"),
        ("professional", "monthly"): Decimal("199.00"),
        ("professional", "annual"): Decimal("165.83"),
        ("enterprise", "monthly"): Decimal("799.00"),
        ("enterprise", "annual"): Decimal("665.83"),
    }


@pytest.mark.parametrize(
    ("billing_cycle", "amount", "expected"),
    [
        ("monthly", "49.00", "49.00"),
        ("annual", "490.00", "40.83"),
        ("annual", "1990.00", "165.83"),
        ("annual", "7990.00", "665.83"),
        ("annual", "0.06", "0.01"),  # 0.005 rounds half-up to 0.01
    ],
)
def test_monthly_recurring_revenue_rounds_half_up(
    billing_cycle: str, amount: str, expected: str
) -> None:
    price = CatalogPrice.model_validate(
        {
            "billing_cycle": billing_cycle,
            "amount": amount,
            "effective_from": date(2020, 1, 1),
        }
    )

    assert price.billing_period_months == (1 if billing_cycle == "monthly" else 12)
    assert price.monthly_recurring_revenue == Decimal(expected)


def test_price_lookup_resolves_effective_dated_prices(project_root: Path) -> None:
    catalog = load_catalog_config(project_root / "config" / "catalog.yaml")

    price = catalog.price_for("starter", "monthly", date(2023, 6, 15))
    assert price.amount == Decimal("49.00")
    assert price.monthly_recurring_revenue == Decimal("49.00")
    assert catalog.price_ref_for("starter", "monthly", date(2023, 6, 15)) == (
        "starter",
        "monthly",
        date(2020, 1, 1),
    )
    assert catalog.plan_for("enterprise").max_users is None

    with pytest.raises(KeyError, match="No monthly price"):
        catalog.price_for("starter", "monthly", date(2019, 12, 31))
    with pytest.raises(KeyError, match="Unknown plan_code"):
        catalog.plan_for("custom")

    assert catalog.find_price_by_ref("starter", "monthly", date(2020, 1, 1)) is not None
    assert catalog.find_price_by_ref("starter", "monthly", date(2021, 1, 1)) is None
    assert catalog.find_price_by_ref("unknown", "monthly", date(2020, 1, 1)) is None


def test_missing_catalog_file_raises_clear_error(tmp_path: Path) -> None:
    with pytest.raises(CatalogConfigError, match="Cannot read catalog config"):
        load_catalog_config(tmp_path / "missing.yaml")


def test_malformed_yaml_raises_clear_error(tmp_path: Path) -> None:
    path = tmp_path / "catalog.yaml"
    path.write_text("plans: [unclosed\n", encoding="utf-8")

    with pytest.raises(CatalogConfigError, match="Invalid YAML"):
        load_catalog_config(path)


def test_non_mapping_yaml_is_rejected(tmp_path: Path) -> None:
    path = tmp_path / "catalog.yaml"
    path.write_text("- starter\n- professional\n", encoding="utf-8")

    with pytest.raises(CatalogConfigError, match="YAML mapping"):
        load_catalog_config(path)


def test_missing_annual_price_is_rejected(tmp_path: Path, catalog_data: dict[str, Any]) -> None:
    catalog_data["plans"][0]["prices"] = [
        {
            "billing_cycle": "monthly",
            "amount": "49.00",
            "effective_from": "2020-01-01",
            "effective_to": "2024-01-01",
        },
        {
            "billing_cycle": "monthly",
            "amount": "59.00",
            "effective_from": "2024-01-01",
            "effective_to": None,
        },
    ]

    with pytest.raises(CatalogConfigError, match="both monthly and annual"):
        _load_mutated(tmp_path, catalog_data)


def test_overlapping_prices_are_rejected(tmp_path: Path, catalog_data: dict[str, Any]) -> None:
    catalog_data["plans"][0]["prices"][0]["effective_to"] = "2025-01-01"
    catalog_data["plans"][0]["prices"].append(
        {
            "billing_cycle": "monthly",
            "amount": "59.00",
            "effective_from": "2024-01-01",
            "effective_to": None,
        }
    )

    with pytest.raises(CatalogConfigError, match="overlapping monthly prices"):
        _load_mutated(tmp_path, catalog_data)


def test_adjacent_price_changes_are_allowed(tmp_path: Path, catalog_data: dict[str, Any]) -> None:
    catalog_data["plans"][0]["prices"][0]["effective_to"] = "2024-01-01"
    catalog_data["plans"][0]["prices"].append(
        {
            "billing_cycle": "monthly",
            "amount": "59.00",
            "effective_from": "2024-01-01",
            "effective_to": None,
        }
    )

    catalog = _load_mutated(tmp_path, catalog_data)
    assert len(catalog.plans[0].prices) == 3


def test_duplicate_plan_codes_are_rejected(tmp_path: Path, catalog_data: dict[str, Any]) -> None:
    catalog_data["plans"].append(deepcopy(catalog_data["plans"][0]))

    with pytest.raises(CatalogConfigError, match="duplicate plan_code"):
        _load_mutated(tmp_path, catalog_data)


def test_unknown_keys_and_invalid_values_are_rejected(
    tmp_path: Path, catalog_data: dict[str, Any]
) -> None:
    bad_currency = deepcopy(catalog_data)
    bad_currency["currency"] = "EUR"
    with pytest.raises(CatalogConfigError):
        _load_mutated(tmp_path, bad_currency)

    bad_amount = deepcopy(catalog_data)
    bad_amount["plans"][0]["prices"][0]["amount"] = "0.00"
    with pytest.raises(CatalogConfigError):
        _load_mutated(tmp_path, bad_amount)

    too_precise = deepcopy(catalog_data)
    too_precise["plans"][0]["prices"][0]["amount"] = "49.999"
    with pytest.raises(CatalogConfigError):
        _load_mutated(tmp_path, too_precise)

    bad_range = deepcopy(catalog_data)
    bad_range["plans"][0]["prices"][0]["effective_to"] = "2020-01-01"
    with pytest.raises(CatalogConfigError, match="effective_to"):
        _load_mutated(tmp_path, bad_range)

    bad_code = deepcopy(catalog_data)
    bad_code["plans"][0]["plan_code"] = "Starter Plan!"
    with pytest.raises(CatalogConfigError):
        _load_mutated(tmp_path, bad_code)

    unknown_key = deepcopy(catalog_data)
    unknown_key["unexpected"] = True
    with pytest.raises(CatalogConfigError):
        _load_mutated(tmp_path, unknown_key)
