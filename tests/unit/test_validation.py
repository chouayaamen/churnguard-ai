"""Tests that the dataset validator rejects corrupted lifecycle, billing, and activity data."""

from __future__ import annotations

from collections import defaultdict
from dataclasses import replace
from datetime import UTC, date, datetime, timedelta
from decimal import Decimal
from typing import Any

import pytest

from churnguard.config import GenerationConfig
from churnguard.db.catalog import CatalogConfig
from churnguard.generation.analysis import derive_churn_episodes
from churnguard.generation.generator import add_months
from churnguard.generation.records import (
    ActivityEventRow,
    GeneratedDataset,
    InvoiceRow,
    PaymentAttemptRow,
    SubscriptionEventRow,
    SubscriptionPeriodRow,
    SubscriptionRow,
)
from churnguard.validation import DatasetValidationError, validate_dataset


def _errors(
    dataset: GeneratedDataset, config: GenerationConfig, catalog: CatalogConfig
) -> list[str]:
    with pytest.raises(DatasetValidationError) as exc_info:
        validate_dataset(dataset, config, catalog)
    return exc_info.value.errors


def _assert_error(
    dataset: GeneratedDataset,
    config: GenerationConfig,
    catalog: CatalogConfig,
    fragment: str,
) -> None:
    errors = _errors(dataset, config, catalog)
    assert any(fragment in error for error in errors), (
        f"expected an error containing {fragment!r}, got: {errors[:8]}"
    )


def _periods_by_sub(dataset: GeneratedDataset) -> dict[int, list[SubscriptionPeriodRow]]:
    grouped: dict[int, list[SubscriptionPeriodRow]] = defaultdict(list)
    for period in dataset.subscription_periods:
        grouped[period.subscription_id].append(period)
    return {sub_id: sorted(rows, key=lambda p: p.start_date) for sub_id, rows in grouped.items()}


def _next_id(rows: Any, attribute: str) -> int:
    return max(getattr(row, attribute) for row in rows) + 1


def test_duplicate_account_id_is_rejected(
    prototype_dataset: GeneratedDataset,
    prototype_config: GenerationConfig,
    catalog: CatalogConfig,
) -> None:
    duplicate = replace(
        prototype_dataset.accounts[-1],
        account_id=prototype_dataset.accounts[0].account_id,
    )
    bad = replace(prototype_dataset, accounts=[*prototype_dataset.accounts, duplicate])

    _assert_error(bad, prototype_config, catalog, "duplicate account_id")


def test_account_attribute_and_timestamp_errors_are_rejected(
    prototype_dataset: GeneratedDataset,
    prototype_config: GenerationConfig,
    catalog: CatalogConfig,
) -> None:
    bad_account = replace(
        prototype_dataset.accounts[0],
        company_size="gigantic",
        country_code="XX",
    )
    bad = replace(prototype_dataset, accounts=[bad_account, *prototype_dataset.accounts[1:]])
    errors = _errors(bad, prototype_config, catalog)
    assert any("invalid company_size" in error for error in errors)
    assert any("invalid country_code" in error for error in errors)

    afternoon = replace(
        prototype_dataset.accounts[0],
        created_at=datetime(2023, 1, 1, 9, 30, tzinfo=UTC),
    )
    bad_time = replace(prototype_dataset, accounts=[afternoon, *prototype_dataset.accounts[1:]])
    _assert_error(bad_time, prototype_config, catalog, "created_at is not midnight UTC")


def test_unknown_price_reference_and_wrong_invoice_amount_are_rejected(
    prototype_dataset: GeneratedDataset,
    prototype_config: GenerationConfig,
    catalog: CatalogConfig,
) -> None:
    first_period = prototype_dataset.subscription_periods[0]
    bad_period = replace(first_period, price_ref=("starter", "monthly", date(1990, 1, 1)))
    patched_periods = [bad_period, *prototype_dataset.subscription_periods[1:]]
    _assert_error(
        replace(prototype_dataset, subscription_periods=patched_periods),
        prototype_config,
        catalog,
        "unknown price reference",
    )

    first_invoice = prototype_dataset.invoices[0]
    bad_invoice = replace(first_invoice, amount=first_invoice.amount + Decimal("1.00"))
    patched_invoices = [bad_invoice, *prototype_dataset.invoices[1:]]
    _assert_error(
        replace(prototype_dataset, invoices=patched_invoices),
        prototype_config,
        catalog,
        "amount differs from catalog price",
    )


def test_non_contiguous_periods_are_rejected(
    prototype_dataset: GeneratedDataset,
    prototype_config: GenerationConfig,
    catalog: CatalogConfig,
) -> None:
    by_sub = _periods_by_sub(prototype_dataset)
    periods = next(rows for rows in by_sub.values() if len(rows) >= 2)
    second = periods[1]
    patched = [
        replace(period, start_date=period.start_date + timedelta(days=1))
        if period.period_id == second.period_id
        else period
        for period in prototype_dataset.subscription_periods
    ]

    _assert_error(
        replace(prototype_dataset, subscription_periods=patched),
        prototype_config,
        catalog,
        "not contiguous",
    )


def test_duplicate_invoice_and_missing_invoice_are_rejected(
    prototype_dataset: GeneratedDataset,
    prototype_config: GenerationConfig,
    catalog: CatalogConfig,
) -> None:
    first_invoice = prototype_dataset.invoices[0]
    extra_invoice = replace(
        first_invoice,
        invoice_id=_next_id(prototype_dataset.invoices, "invoice_id"),
    )
    _assert_error(
        replace(
            prototype_dataset,
            invoices=[*prototype_dataset.invoices, extra_invoice],
        ),
        prototype_config,
        catalog,
        "expected exactly one invoice",
    )

    missing = prototype_dataset.invoices[1:]
    _assert_error(
        replace(prototype_dataset, invoices=missing),
        prototype_config,
        catalog,
        "expected exactly one invoice",
    )


def test_multiple_successful_payment_attempts_are_rejected(
    prototype_dataset: GeneratedDataset,
    prototype_config: GenerationConfig,
    catalog: CatalogConfig,
) -> None:
    success = next(a for a in prototype_dataset.payment_attempts if a.outcome == "succeeded")
    duplicate_success = replace(
        success,
        payment_attempt_id=_next_id(prototype_dataset.payment_attempts, "payment_attempt_id"),
    )
    _assert_error(
        replace(
            prototype_dataset,
            payment_attempts=[*prototype_dataset.payment_attempts, duplicate_success],
        ),
        prototype_config,
        catalog,
        "more than one successful payment attempt",
    )


def test_missing_renewal_event_is_rejected(
    prototype_dataset: GeneratedDataset,
    prototype_config: GenerationConfig,
    catalog: CatalogConfig,
) -> None:
    index = next(
        i
        for i, event in enumerate(prototype_dataset.subscription_events)
        if event.event_type == "renewed"
    )
    events = [event for i, event in enumerate(prototype_dataset.subscription_events) if i != index]

    _assert_error(
        replace(prototype_dataset, subscription_events=events),
        prototype_config,
        catalog,
        "boundary lifecycle events do not match periods",
    )


def test_voluntary_churn_requires_a_cancellation_request(
    prototype_dataset: GeneratedDataset,
    prototype_config: GenerationConfig,
    catalog: CatalogConfig,
) -> None:
    episode = next(
        e for e in derive_churn_episodes(prototype_dataset) if e.churn_type == "voluntary"
    )
    events = [
        event
        for event in prototype_dataset.subscription_events
        if not (
            event.subscription_id == episode.subscription_id
            and event.event_type == "cancellation_requested"
        )
    ]

    _assert_error(
        replace(prototype_dataset, subscription_events=events),
        prototype_config,
        catalog,
        "voluntary churn without a cancellation request",
    )


def test_invalid_churn_metadata_and_date_mismatch_are_rejected(
    prototype_dataset: GeneratedDataset,
    prototype_config: GenerationConfig,
    catalog: CatalogConfig,
) -> None:
    index = next(
        i
        for i, event in enumerate(prototype_dataset.subscription_events)
        if event.event_type == "churned"
    )
    original = prototype_dataset.subscription_events[index]

    bad_type = replace(original, metadata={"churn_type": "accidental", "primary_reason": "x"})
    patched = [
        bad_type if i == index else event
        for i, event in enumerate(prototype_dataset.subscription_events)
    ]
    _assert_error(
        replace(prototype_dataset, subscription_events=patched),
        prototype_config,
        catalog,
        "invalid churn_type",
    )

    shifted = replace(
        original,
        effective_date=(original.effective_date or original.occurred_at.date()) + timedelta(days=1),
    )
    patched_shifted = [
        shifted if i == index else event
        for i, event in enumerate(prototype_dataset.subscription_events)
    ]
    _assert_error(
        replace(prototype_dataset, subscription_events=patched_shifted),
        prototype_config,
        catalog,
        "churned event date differs from final period end",
    )


def test_activity_after_churn_is_rejected(
    prototype_dataset: GeneratedDataset,
    prototype_config: GenerationConfig,
    catalog: CatalogConfig,
) -> None:
    episode = next(
        e for e in derive_churn_episodes(prototype_dataset) if e.churn_type == "voluntary"
    )
    user = next(u for u in prototype_dataset.account_users if u.account_id == episode.account_id)
    event = ActivityEventRow(
        event_id=_next_id(prototype_dataset.activity_events, "event_id"),
        account_id=episode.account_id,
        user_id=user.user_id,
        event_type="login",
        occurred_at=datetime(
            episode.effective_churn_date.year,
            episode.effective_churn_date.month,
            episode.effective_churn_date.day,
            12,
            0,
            tzinfo=UTC,
        ),
    )

    _assert_error(
        replace(
            prototype_dataset,
            activity_events=[*prototype_dataset.activity_events, event],
        ),
        prototype_config,
        catalog,
        "account not active on",
    )


def test_activity_with_wrong_account_user_pair_is_rejected(
    prototype_dataset: GeneratedDataset,
    prototype_config: GenerationConfig,
    catalog: CatalogConfig,
) -> None:
    event = prototype_dataset.activity_events[0]
    other_user = next(
        user for user in prototype_dataset.account_users if user.account_id != event.account_id
    )
    patched = [replace(event, user_id=other_user.user_id), *prototype_dataset.activity_events[1:]]

    _assert_error(
        replace(prototype_dataset, activity_events=patched),
        prototype_config,
        catalog,
        "user belongs to another account",
    )


def test_activity_by_deactivated_user_is_rejected(
    prototype_dataset: GeneratedDataset,
    prototype_config: GenerationConfig,
    catalog: CatalogConfig,
) -> None:
    deactivated_user = next(
        user for user in prototype_dataset.account_users if user.deactivated_at is not None
    )
    deactivated_at = deactivated_user.deactivated_at
    assert deactivated_at is not None
    event = ActivityEventRow(
        event_id=_next_id(prototype_dataset.activity_events, "event_id"),
        account_id=deactivated_user.account_id,
        user_id=deactivated_user.user_id,
        event_type="login",
        occurred_at=deactivated_at + timedelta(hours=9),
    )

    _assert_error(
        replace(
            prototype_dataset,
            activity_events=[*prototype_dataset.activity_events, event],
        ),
        prototype_config,
        catalog,
        "user already deactivated",
    )


def test_ticket_timestamp_ordering_and_user_deactivation_are_validated(
    prototype_dataset: GeneratedDataset,
    prototype_config: GenerationConfig,
    catalog: CatalogConfig,
) -> None:
    ticket_index = next(
        i
        for i, ticket in enumerate(prototype_dataset.support_tickets)
        if ticket.resolved_at is not None and ticket.first_response_at is not None
    )
    ticket = prototype_dataset.support_tickets[ticket_index]
    assert ticket.first_response_at is not None
    bad_ticket = replace(
        ticket,
        first_response_at=ticket.created_at - timedelta(hours=2),
        resolved_at=ticket.created_at - timedelta(hours=1),
    )
    patched_tickets = [
        bad_ticket if i == ticket_index else other
        for i, other in enumerate(prototype_dataset.support_tickets)
    ]
    _assert_error(
        replace(prototype_dataset, support_tickets=patched_tickets),
        prototype_config,
        catalog,
        "resolved_at before created_at",
    )

    user_index = next(
        i for i, user in enumerate(prototype_dataset.account_users) if user.role != "admin"
    )
    user = prototype_dataset.account_users[user_index]
    bad_user = replace(user, deactivated_at=user.created_at)
    patched_users = [
        bad_user if i == user_index else other
        for i, other in enumerate(prototype_dataset.account_users)
    ]
    _assert_error(
        replace(prototype_dataset, account_users=patched_users),
        prototype_config,
        catalog,
        "deactivated_at must be after created_at",
    )


def test_reactivation_starting_before_parent_churn_is_rejected(
    prototype_dataset: GeneratedDataset,
    prototype_config: GenerationConfig,
    catalog: CatalogConfig,
) -> None:
    parent_episode = derive_churn_episodes(prototype_dataset)[0]
    parent_subscription = next(
        sub
        for sub in prototype_dataset.subscriptions
        if sub.subscription_id == parent_episode.subscription_id
    )
    parent_period = _periods_by_sub(prototype_dataset)[parent_subscription.subscription_id][-1]
    parent_end = parent_episode.effective_churn_date
    price = catalog.find_price_by_ref(*parent_period.price_ref)
    assert price is not None

    new_subscription_id = _next_id(prototype_dataset.subscriptions, "subscription_id")
    new_period_id = _next_id(prototype_dataset.subscription_periods, "period_id")
    new_event_id = _next_id(prototype_dataset.subscription_events, "event_id")
    new_invoice_id = _next_id(prototype_dataset.invoices, "invoice_id")
    new_attempt_id = _next_id(prototype_dataset.payment_attempts, "payment_attempt_id")
    due_date = parent_end + timedelta(
        days=prototype_config.generation.payments.due_days_after_invoice
    )

    new_subscription = SubscriptionRow(
        subscription_id=new_subscription_id,
        account_id=parent_subscription.account_id,
        reactivated_from_subscription_id=parent_subscription.subscription_id,
        created_at=datetime(parent_end.year, parent_end.month, parent_end.day, tzinfo=UTC),
    )
    new_period = SubscriptionPeriodRow(
        period_id=new_period_id,
        subscription_id=new_subscription_id,
        price_ref=parent_period.price_ref,
        start_date=parent_end,
        end_date=add_months(parent_end, 1),
        start_reason="reactivation",
    )
    new_event = SubscriptionEventRow(
        event_id=new_event_id,
        subscription_id=new_subscription_id,
        event_type="subscription_started",
        occurred_at=datetime(parent_end.year, parent_end.month, parent_end.day, tzinfo=UTC),
        effective_date=None,
        old_price_ref=None,
        new_price_ref=parent_period.price_ref,
        metadata={},
    )
    new_invoice = InvoiceRow(
        invoice_id=new_invoice_id,
        period_id=new_period_id,
        invoice_date=parent_end,
        due_date=due_date,
        amount=price.amount,
        currency="USD",
    )
    new_attempt = PaymentAttemptRow(
        payment_attempt_id=new_attempt_id,
        invoice_id=new_invoice_id,
        attempted_at=datetime(parent_end.year, parent_end.month, parent_end.day, tzinfo=UTC),
        amount=price.amount,
        outcome="succeeded",
        failure_reason=None,
    )
    bad = replace(
        prototype_dataset,
        subscriptions=[*prototype_dataset.subscriptions, new_subscription],
        subscription_periods=[*prototype_dataset.subscription_periods, new_period],
        subscription_events=[*prototype_dataset.subscription_events, new_event],
        invoices=[*prototype_dataset.invoices, new_invoice],
        payment_attempts=[*prototype_dataset.payment_attempts, new_attempt],
    )

    _assert_error(
        bad,
        prototype_config,
        catalog,
        "reactivation must start after parent churn date",
    )


def test_observation_window_mismatch_is_rejected(
    prototype_dataset: GeneratedDataset,
    prototype_config: GenerationConfig,
    catalog: CatalogConfig,
) -> None:
    bad = replace(prototype_dataset, observation_end_date=date(2023, 7, 31))

    _assert_error(bad, prototype_config, catalog, "does not match configuration")
