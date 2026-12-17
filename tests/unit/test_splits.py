"""Tests for chronological split policy and feature schema definitions."""

from __future__ import annotations

from datetime import date

import pandas as pd
import pytest

from churnguard.features.export import assign_splits
from churnguard.features.schema import (
    CATEGORICAL_FEATURES,
    DEFAULT_SPLIT_POLICY,
    EXCLUDED_SPLIT,
    ID_COLUMNS,
    LABEL_COLUMNS,
    MODEL_FEATURES,
    NON_FEATURE_COLUMNS,
    NUMERIC_FEATURES,
    SplitWindow,
    validate_split_policy,
)


def test_default_split_policy_respects_sixty_day_embargo() -> None:
    validate_split_policy(DEFAULT_SPLIT_POLICY, horizon_days=60)

    assert [window.name for window in DEFAULT_SPLIT_POLICY] == ["train", "validation", "test"]
    train, validation, test = DEFAULT_SPLIT_POLICY
    assert (train.start_date, train.end_date) == (date(2023, 2, 28), date(2023, 8, 31))
    assert (validation.start_date, validation.end_date) == (date(2023, 10, 31), date(2024, 2, 29))
    assert (test.start_date, test.end_date) == (date(2024, 4, 30), date(2024, 10, 31))
    assert (validation.start_date - train.end_date).days == 61
    assert (test.start_date - validation.end_date).days == 61
    # Each split is a month-end to month-end window.
    for window in DEFAULT_SPLIT_POLICY:
        assert (window.end_date.replace(day=28) + pd.offsets.MonthEnd(0)).date() == window.end_date


def test_invalid_split_policies_are_rejected() -> None:
    too_small_gap = (
        SplitWindow("train", date(2023, 2, 28), date(2023, 8, 31)),
        SplitWindow("validation", date(2023, 10, 30), date(2024, 2, 29)),
        SplitWindow("test", date(2024, 4, 30), date(2024, 10, 31)),
    )
    with pytest.raises(ValueError, match="embargo"):
        validate_split_policy(too_small_gap)

    reversed_window = (
        SplitWindow("train", date(2023, 8, 31), date(2023, 2, 28)),
        *DEFAULT_SPLIT_POLICY[1:],
    )
    with pytest.raises(ValueError, match="end before start"):
        validate_split_policy(reversed_window)

    wrong_names = (
        SplitWindow("training", date(2023, 2, 28), date(2023, 8, 31)),
        *DEFAULT_SPLIT_POLICY[1:],
    )
    with pytest.raises(ValueError, match="split names"):
        validate_split_policy(wrong_names)

    with pytest.raises(ValueError, match="exactly 3 windows"):
        validate_split_policy(DEFAULT_SPLIT_POLICY[:2])


def test_assign_splits_maps_boundaries_and_embargo_dates() -> None:
    dates = pd.Series(
        [
            date(2023, 1, 31),  # warm-up
            date(2023, 2, 28),  # first train snapshot
            date(2023, 8, 31),  # last train snapshot
            date(2023, 9, 30),  # embargo gap
            date(2023, 10, 31),  # first validation snapshot
            date(2024, 2, 29),  # last validation snapshot
            date(2024, 3, 31),  # embargo gap
            date(2024, 4, 30),  # first test snapshot
            date(2024, 10, 31),  # last test snapshot
            date(2024, 11, 30),  # censored
        ]
    )
    assigned = assign_splits(dates).tolist()
    assert assigned == [
        EXCLUDED_SPLIT,
        "train",
        "train",
        EXCLUDED_SPLIT,
        "validation",
        "validation",
        EXCLUDED_SPLIT,
        "test",
        "test",
        EXCLUDED_SPLIT,
    ]


def test_feature_schema_never_overlaps_identifiers_or_labels() -> None:
    assert set(NUMERIC_FEATURES).isdisjoint(CATEGORICAL_FEATURES)
    assert tuple(MODEL_FEATURES) == NUMERIC_FEATURES + CATEGORICAL_FEATURES
    forbidden = set(NON_FEATURE_COLUMNS) | set(ID_COLUMNS) | set(LABEL_COLUMNS)
    assert set(MODEL_FEATURES).isdisjoint(forbidden)
    assert {"account_id", "snapshot_id", "label_status", "churn_within_horizon"} <= forbidden
    assert len(MODEL_FEATURES) == len(set(MODEL_FEATURES))
