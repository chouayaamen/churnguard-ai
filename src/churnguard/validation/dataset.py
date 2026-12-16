"""Business-rule and temporal validation of a generated dataset.

The validator runs before any database load and fails loudly with a list of
specific violations. It re-derives lifecycle facts independently from the
generator's bookkeeping and checks cross-table temporal consistency.
"""

from __future__ import annotations

from collections import defaultdict
from collections.abc import Iterable
from datetime import UTC, date, datetime, time, timedelta
from typing import Any

from churnguard.config.models import GenerationConfig
from churnguard.db.catalog import CatalogConfig
from churnguard.generation.analysis import derive_churn_episodes
from churnguard.generation.generator import (
    EVENT_TYPES,
    PLAN_ORDER,
    SYNTHETIC_SOURCE_NAME,
    TICKET_CATEGORIES,
)
from churnguard.generation.records import GeneratedDataset, SubscriptionEventRow

SUBSCRIPTION_EVENT_TYPES: frozenset[str] = frozenset(
    {
        "subscription_started",
        "renewed",
        "upgraded",
        "downgraded",
        "cancellation_requested",
        "cancellation_revoked",
        "churned",
    }
)
START_REASONS: frozenset[str] = frozenset(
    {"new", "renewal", "upgrade", "downgrade", "reactivation"}
)
USER_ROLES: frozenset[str] = frozenset({"admin", "editor", "viewer"})
PRIORITIES: frozenset[str] = frozenset({"low", "medium", "high", "urgent"})
TICKET_CATEGORY_NAMES: frozenset[str] = frozenset(name for name, _ in TICKET_CATEGORIES)
PAYMENT_OUTCOMES: frozenset[str] = frozenset({"succeeded", "failed"})
VOLUNTARY_REASONS: frozenset[str] = frozenset(
    {
        "low_adoption",
        "engagement_decline",
        "support_friction",
        "price_value",
        "competitor",
        "missing_features",
        "business_closed",
        "project_ended",
    }
)


class DatasetValidationError(ValueError):
    """Raised when a generated dataset violates one or more data rules."""

    def __init__(self, errors: list[str]) -> None:
        self.errors = errors
        preview = "\n".join(f"  - {error}" for error in errors[:15])
        extra = f"\n  ... and {len(errors) - 15} more" if len(errors) > 15 else ""
        super().__init__(
            f"Generated dataset failed validation ({len(errors)} issues):\n{preview}{extra}"
        )


def _is_utc(value: datetime) -> bool:
    return value.tzinfo is not None and value.utcoffset() == timedelta(0)


def _check_unique[T](rows: Iterable[T], attribute: str, label: str, errors: list[str]) -> None:
    seen: set[int] = set()
    for row in rows:
        value = getattr(row, attribute)
        if value in seen:
            errors.append(f"{label}: duplicate {attribute}={value}")
        seen.add(value)


def _period_covers(periods: list[Any], day: date) -> Any | None:
    for period in periods:
        if period.start_date <= day < period.end_date:
            return period
    return None


def validate_dataset(
    dataset: GeneratedDataset, config: GenerationConfig, catalog: CatalogConfig
) -> None:
    """Validate all lifecycle, billing, activity, and temporal rules.

    Raises:
        DatasetValidationError: If any rule is violated.
    """
    errors: list[str] = []
    err = errors.append
    obs_start = dataset.observation_start_date
    obs_end = dataset.observation_end_date
    if obs_start != config.observation_start_date or obs_end != config.observation_end_date:
        err("dataset observation window does not match configuration")
    if dataset.seed != config.seed:
        err("dataset seed does not match configuration")
    obs_end_ts = datetime.combine(obs_end, time(23, 59, 59), tzinfo=UTC)
    due_days = config.generation.payments.due_days_after_invoice
    grace_days = config.generation.payments.dunning_grace_days

    # ------------------------------------------------------------------
    # Uniqueness
    # ------------------------------------------------------------------
    _check_unique(dataset.accounts, "account_id", "accounts", errors)
    _check_unique(dataset.account_users, "user_id", "account_users", errors)
    _check_unique(dataset.subscriptions, "subscription_id", "subscriptions", errors)
    _check_unique(dataset.subscription_periods, "period_id", "subscription_periods", errors)
    _check_unique(dataset.subscription_events, "event_id", "subscription_events", errors)
    _check_unique(dataset.activity_events, "event_id", "activity_events", errors)
    _check_unique(dataset.support_tickets, "ticket_id", "support_tickets", errors)
    _check_unique(dataset.invoices, "invoice_id", "invoices", errors)
    _check_unique(dataset.payment_attempts, "payment_attempt_id", "payment_attempts", errors)

    # ------------------------------------------------------------------
    # Accounts
    # ------------------------------------------------------------------
    accounts = {account.account_id: account for account in dataset.accounts}
    for account in dataset.accounts:
        if account.source_name != SYNTHETIC_SOURCE_NAME:
            err(f"account {account.account_id}: unknown source_name {account.source_name!r}")
        if account.company_size not in config.business.company_sizes:
            err(f"account {account.account_id}: invalid company_size {account.company_size!r}")
        if account.industry not in config.business.industries:
            err(f"account {account.account_id}: invalid industry {account.industry!r}")
        if account.country_code not in config.business.countries:
            err(f"account {account.account_id}: invalid country_code {account.country_code!r}")
        if not _is_utc(account.created_at):
            err(f"account {account.account_id}: created_at is not UTC")
        elif account.created_at.time() != time(0, 0):
            err(f"account {account.account_id}: created_at is not midnight UTC")
        if not (obs_start <= account.created_at.date() <= obs_end):
            err(f"account {account.account_id}: created_at outside observation window")

    # ------------------------------------------------------------------
    # Users
    # ------------------------------------------------------------------
    users = {user.user_id: user for user in dataset.account_users}
    users_by_account: dict[int, list[Any]] = defaultdict(list)
    for user_row in dataset.account_users:
        user_account = accounts.get(user_row.account_id)
        if user_account is None:
            err(f"user {user_row.user_id}: unknown account {user_row.account_id}")
            continue
        users_by_account[user_row.account_id].append(user_row)
        if user_row.role not in USER_ROLES:
            err(f"user {user_row.user_id}: invalid role {user_row.role!r}")
        if not _is_utc(user_row.created_at):
            err(f"user {user_row.user_id}: created_at is not UTC")
        elif user_row.created_at.date() != user_account.created_at.date():
            err(f"user {user_row.user_id}: created_at date differs from account creation date")
        if user_row.deactivated_at is not None:
            if not _is_utc(user_row.deactivated_at):
                err(f"user {user_row.user_id}: deactivated_at is not UTC")
            elif user_row.deactivated_at <= user_row.created_at:
                err(f"user {user_row.user_id}: deactivated_at must be after created_at")
            elif user_row.deactivated_at.date() > obs_end:
                err(f"user {user_row.user_id}: deactivated_at after observation end")
    for account_id in accounts:
        account_users = users_by_account.get(account_id, [])
        if not account_users:
            err(f"account {account_id}: has no users")
        elif not any(user_row.role == "admin" for user_row in account_users):
            err(f"account {account_id}: has no admin user")

    # ------------------------------------------------------------------
    # Subscriptions and periods
    # ------------------------------------------------------------------
    subscriptions = {sub.subscription_id: sub for sub in dataset.subscriptions}
    periods_by_sub: dict[int, list[Any]] = defaultdict(list)
    for period in dataset.subscription_periods:
        if period.subscription_id not in subscriptions:
            err(f"period {period.period_id}: unknown subscription {period.subscription_id}")
            continue
        periods_by_sub[period.subscription_id].append(period)
        if period.end_date <= period.start_date:
            err(f"period {period.period_id}: end_date must be after start_date")
        if period.start_reason not in START_REASONS:
            err(f"period {period.period_id}: invalid start_reason {period.start_reason!r}")
        if period.start_date > obs_end:
            err(f"period {period.period_id}: starts after observation end")
        plan_code, billing_cycle, effective_from = period.price_ref
        price = catalog.find_price_by_ref(plan_code, billing_cycle, effective_from)
        if price is None:
            err(f"period {period.period_id}: unknown price reference {period.price_ref}")
        elif not (
            price.effective_from <= period.start_date
            and (price.effective_to is None or period.start_date < price.effective_to)
        ):
            err(f"period {period.period_id}: price reference not effective on period start")

    reactivation_parents: set[int] = set()
    periods_by_account: dict[int, list[Any]] = defaultdict(list)
    first_start_by_sub: dict[int, date] = {}
    last_end_by_sub: dict[int, date] = {}
    plan_codes_by_sub: dict[int, list[str]] = {}

    for subscription_id, subscription in subscriptions.items():
        sub_account = accounts.get(subscription.account_id)
        if sub_account is None:
            err(f"subscription {subscription_id}: unknown account {subscription.account_id}")
            continue
        if not _is_utc(subscription.created_at):
            err(f"subscription {subscription_id}: created_at is not UTC")
        parent_id = subscription.reactivated_from_subscription_id
        if parent_id is not None:
            if parent_id == subscription_id:
                err(f"subscription {subscription_id}: cannot reactivate from itself")
            elif parent_id not in subscriptions:
                err(f"subscription {subscription_id}: unknown reactivation parent {parent_id}")
            else:
                if subscriptions[parent_id].account_id != subscription.account_id:
                    err(
                        f"subscription {subscription_id}: reactivation parent belongs to "
                        "another account"
                    )
                if parent_id in reactivation_parents:
                    err(f"subscription {parent_id}: reactivated more than once")
                reactivation_parents.add(parent_id)

        periods = sorted(periods_by_sub.get(subscription_id, []), key=lambda p: p.start_date)
        if not periods:
            err(f"subscription {subscription_id}: has no billing periods")
            continue
        first_start_by_sub[subscription_id] = periods[0].start_date
        last_end_by_sub[subscription_id] = periods[-1].end_date
        if subscription.created_at.date() != periods[0].start_date:
            err(f"subscription {subscription_id}: created_at date must equal first period start")
        if periods[0].start_date < sub_account.created_at.date():
            err(f"subscription {subscription_id}: starts before account creation")

        expected_first_reason = "reactivation" if parent_id is not None else "new"
        if periods[0].start_reason != expected_first_reason:
            err(
                f"subscription {subscription_id}: first period start_reason must be "
                f"{expected_first_reason!r}"
            )
        if parent_id is None and periods[0].start_date != sub_account.created_at.date():
            err(
                f"account {sub_account.account_id}: first subscription must start at "
                "account creation"
            )
        if parent_id is not None and parent_id in subscriptions:
            parent_periods = periods_by_sub.get(parent_id, [])
            if parent_periods:
                parent_end = max(p.end_date for p in parent_periods)
                if periods[0].start_date <= parent_end:
                    err(
                        f"subscription {subscription_id}: reactivation must start after "
                        "parent churn date"
                    )

        plan_codes: list[str] = []
        previous_plan: str | None = None
        previous_cycle: str | None = None
        for index, period in enumerate(periods):
            periods_by_account[subscription.account_id].append(period)
            plan_code, billing_cycle, _ = period.price_ref
            plan_codes.append(plan_code)
            if index == 0:
                previous_plan, previous_cycle = plan_code, billing_cycle
                continue
            previous = periods[index - 1]
            if period.start_date != previous.end_date:
                err(
                    f"subscription {subscription_id}: periods are not contiguous "
                    f"({previous.end_date} -> {period.start_date})"
                )
            if billing_cycle != previous_cycle:
                err(f"period {period.period_id}: billing cycle changed mid-subscription")
            previous_rank = PLAN_ORDER.index(previous_plan) if previous_plan in PLAN_ORDER else -1
            current_rank = PLAN_ORDER.index(plan_code) if plan_code in PLAN_ORDER else -1
            if period.start_reason == "renewal" and plan_code != previous_plan:
                err(
                    f"period {period.period_id}: renewal changed plan without "
                    "upgrade/downgrade reason"
                )
            elif period.start_reason == "upgrade" and current_rank <= previous_rank:
                err(f"period {period.period_id}: upgrade must move to a higher plan")
            elif period.start_reason == "downgrade" and current_rank >= previous_rank:
                err(f"period {period.period_id}: downgrade must move to a lower plan")
            elif period.start_reason not in ("renewal", "upgrade", "downgrade"):
                err(f"period {period.period_id}: invalid renewal-period start_reason")
            previous_plan, previous_cycle = plan_code, billing_cycle
        plan_codes_by_sub[subscription_id] = plan_codes

        # User count must fit every plan the account ever holds.
        for plan_code in set(plan_codes):
            try:
                plan = catalog.plan_for(plan_code)
            except KeyError:
                err(f"subscription {subscription_id}: plan {plan_code!r} not in catalog")
                continue
            if (
                plan.max_users is not None
                and len(users_by_account[subscription.account_id]) > plan.max_users
            ):
                err(
                    f"account {subscription.account_id}: "
                    f"{len(users_by_account[subscription.account_id])} users exceed plan "
                    f"{plan_code!r} max_users={plan.max_users}"
                )

    # ------------------------------------------------------------------
    # Lifecycle events and churn episodes
    # ------------------------------------------------------------------
    events_by_sub: dict[int, list[SubscriptionEventRow]] = defaultdict(list)
    for event in dataset.subscription_events:
        if event.subscription_id not in subscriptions:
            err(f"subscription event {event.event_id}: unknown subscription")
            continue
        events_by_sub[event.subscription_id].append(event)
        if event.event_type not in SUBSCRIPTION_EVENT_TYPES:
            err(f"subscription event {event.event_id}: invalid event_type {event.event_type!r}")
        if not _is_utc(event.occurred_at):
            err(f"subscription event {event.event_id}: occurred_at is not UTC")
        elif event.occurred_at.date() > obs_end:
            err(f"subscription event {event.event_id}: occurred after observation end")
        if not isinstance(event.metadata, dict):
            err(f"subscription event {event.event_id}: metadata must be a dict")

    episodes = derive_churn_episodes(dataset)
    episodes_by_sub = {episode.subscription_id: episode for episode in episodes}
    churn_events_by_sub: dict[int, list[SubscriptionEventRow]] = defaultdict(list)
    for event in dataset.subscription_events:
        if event.event_type == "churned":
            churn_events_by_sub[event.subscription_id].append(event)
    for subscription_id in subscriptions:
        churn_events = churn_events_by_sub.get(subscription_id, [])
        episode = episodes_by_sub.get(subscription_id)
        if episode is None:
            if churn_events:
                err(
                    f"subscription {subscription_id}: churned event without an observed "
                    "churn episode"
                )
            continue
        if len(churn_events) != 1:
            err(f"subscription {subscription_id}: expected exactly one churned event")
            continue
        churn_event = churn_events[0]
        if churn_event.effective_date != episode.effective_churn_date:
            err(f"subscription {subscription_id}: churned event date differs from final period end")
        if churn_event.occurred_at.date() != episode.effective_churn_date:
            err(
                f"subscription {subscription_id}: churned event occurred_at differs from "
                "effective date"
            )
        if episode.churn_type == "voluntary":
            if episode.primary_reason not in VOLUNTARY_REASONS:
                err(
                    f"subscription {subscription_id}: invalid voluntary churn reason "
                    f"{episode.primary_reason!r}"
                )
            churn_date = episode.effective_churn_date
            final_period = max(periods_by_sub.get(subscription_id, []), key=lambda p: p.start_date)
            requests = [
                e
                for e in events_by_sub.get(subscription_id, [])
                if e.event_type == "cancellation_requested"
                and final_period.start_date <= e.occurred_at.date() < churn_date
            ]
            if not requests:
                err(
                    f"subscription {subscription_id}: voluntary churn without a "
                    "cancellation request"
                )
            else:
                last_request = max(requests, key=lambda e: (e.occurred_at, e.event_id))
                revocations = [
                    e
                    for e in events_by_sub.get(subscription_id, [])
                    if e.event_type == "cancellation_revoked"
                    and last_request.occurred_at < e.occurred_at
                    and e.occurred_at.date() < churn_date
                ]
                if revocations:
                    err(
                        f"subscription {subscription_id}: voluntary churn after a "
                        "cancellation revocation"
                    )
        elif episode.churn_type == "involuntary":
            if episode.primary_reason != "payment_failure":
                err(
                    f"subscription {subscription_id}: involuntary churn must have "
                    "primary_reason payment_failure"
                )
        else:
            err(f"subscription {subscription_id}: invalid churn_type {episode.churn_type!r}")

    for subscription_id, subscription_events in events_by_sub.items():
        periods = sorted(periods_by_sub.get(subscription_id, []), key=lambda p: p.start_date)
        if not periods:
            continue
        starts = {period.start_date: (i, period) for i, period in enumerate(periods)}
        expected_boundary_events: list[tuple[date, str]] = [
            (periods[0].start_date, "subscription_started")
        ]
        for period in periods[1:]:
            event_type = {
                "renewal": "renewed",
                "upgrade": "upgraded",
                "downgrade": "downgraded",
            }.get(period.start_reason)
            if event_type:
                expected_boundary_events.append((period.start_date, event_type))
        actual_boundary_events = [
            (event.occurred_at.date(), event.event_type)
            for event in subscription_events
            if event.event_type in ("subscription_started", "renewed", "upgraded", "downgraded")
        ]
        if sorted(actual_boundary_events) != sorted(expected_boundary_events):
            err(f"subscription {subscription_id}: boundary lifecycle events do not match periods")
        # Validate price references on boundary events.
        for event in subscription_events:
            if event.occurred_at.date() not in starts:
                continue
            _, period = starts[event.occurred_at.date()]
            if (
                event.event_type == "subscription_started"
                and event.new_price_ref != period.price_ref
            ):
                err(
                    f"subscription event {event.event_id}: started event price differs "
                    "from period price"
                )
            if event.event_type == "renewed" and event.new_price_ref != period.price_ref:
                err(
                    f"subscription event {event.event_id}: renewed event price differs "
                    "from period price"
                )
        for index, period in enumerate(periods):
            if index == 0 or period.start_reason not in ("upgrade", "downgrade"):
                continue
            matching = [
                e
                for e in subscription_events
                if e.occurred_at.date() == period.start_date
                and e.event_type
                == ("upgraded" if period.start_reason == "upgrade" else "downgraded")
            ]
            if len(matching) != 1:
                continue
            event = matching[0]
            if (
                event.old_price_ref != periods[index - 1].price_ref
                or event.new_price_ref != period.price_ref
            ):
                err(f"subscription event {event.event_id}: plan-change price references mismatch")

        # Cancellation request/revocation event checks.
        event_account = accounts.get(subscriptions[subscription_id].account_id)
        for event in subscription_events:
            event_day = event.occurred_at.date()
            if event_account is not None and event_day < event_account.created_at.date():
                err(f"subscription event {event.event_id}: occurred before account creation")
            if event.event_type == "cancellation_requested":
                covering = _period_covers(periods, event_day)
                if covering is None:
                    err(
                        f"subscription event {event.event_id}: cancellation request outside "
                        "active period"
                    )
                elif event.effective_date != covering.end_date:
                    err(
                        f"subscription event {event.event_id}: request effective_date "
                        "differs from period end"
                    )
            elif event.event_type == "cancellation_revoked":
                covering = _period_covers(periods, event_day)
                if covering is None:
                    err(f"subscription event {event.event_id}: revocation outside active period")
                    continue
                prior_requests = [
                    e
                    for e in subscription_events
                    if e.event_type == "cancellation_requested"
                    and covering.start_date <= e.occurred_at.date() <= event_day
                    and e.occurred_at < event.occurred_at
                ]
                if not prior_requests:
                    err(
                        f"subscription event {event.event_id}: revocation without a prior "
                        "cancellation request"
                    )

    # ------------------------------------------------------------------
    # Invoices and payment attempts
    # ------------------------------------------------------------------
    period_by_id = {
        period_item.period_id: period_item for period_item in dataset.subscription_periods
    }
    invoice_by_id = {invoice_item.invoice_id: invoice_item for invoice_item in dataset.invoices}
    invoices_by_period: dict[int, list[Any]] = defaultdict(list)
    for invoice_row in dataset.invoices:
        invoice_period = period_by_id.get(invoice_row.period_id)
        if invoice_period is None:
            err(f"invoice {invoice_row.invoice_id}: unknown period {invoice_row.period_id}")
            continue
        invoices_by_period[invoice_row.period_id].append(invoice_row)
        if invoice_row.currency != "USD":
            err(f"invoice {invoice_row.invoice_id}: currency must be USD")
        if invoice_row.due_date != invoice_row.invoice_date + timedelta(days=due_days):
            err(
                f"invoice {invoice_row.invoice_id}: due_date does not equal "
                f"invoice_date + {due_days} days"
            )
        if invoice_row.invoice_date != invoice_period.start_date:
            err(f"invoice {invoice_row.invoice_id}: invoice_date must equal period start_date")
        plan_code, billing_cycle, effective_from = invoice_period.price_ref
        price = catalog.find_price_by_ref(plan_code, billing_cycle, effective_from)
        if price is not None and invoice_row.amount != price.amount:
            err(f"invoice {invoice_row.invoice_id}: amount differs from catalog price")
    for period_id in period_by_id:
        if len(invoices_by_period.get(period_id, [])) != 1:
            err(f"period {period_id}: expected exactly one invoice")

    attempts_by_invoice: dict[int, list[Any]] = defaultdict(list)
    for attempt_row in dataset.payment_attempts:
        attempt_invoice = invoice_by_id.get(attempt_row.invoice_id)
        if attempt_invoice is None:
            err(f"payment attempt {attempt_row.payment_attempt_id}: unknown invoice")
            continue
        attempts_by_invoice[attempt_row.invoice_id].append(attempt_row)
        if not _is_utc(attempt_row.attempted_at):
            err(f"payment attempt {attempt_row.payment_attempt_id}: attempted_at is not UTC")
        attempt_day = attempt_row.attempted_at.date()
        if attempt_day < attempt_invoice.invoice_date or attempt_day > obs_end:
            err(
                f"payment attempt {attempt_row.payment_attempt_id}: attempted_at outside "
                "invoice/observation window"
            )
        if attempt_row.amount != attempt_invoice.amount:
            err(f"payment attempt {attempt_row.payment_attempt_id}: amount differs from invoice")
        if attempt_row.outcome not in PAYMENT_OUTCOMES:
            err(
                f"payment attempt {attempt_row.payment_attempt_id}: invalid outcome "
                f"{attempt_row.outcome!r}"
            )
        if attempt_row.outcome == "succeeded" and attempt_row.failure_reason is not None:
            err(
                f"payment attempt {attempt_row.payment_attempt_id}: succeeded attempt has "
                "failure_reason"
            )
        if attempt_row.outcome == "failed" and not attempt_row.failure_reason:
            err(
                f"payment attempt {attempt_row.payment_attempt_id}: failed attempt needs "
                "failure_reason"
            )

    for invoice_row in dataset.invoices:
        invoice_period = period_by_id.get(invoice_row.period_id)
        if invoice_period is None:
            continue
        subscription_id = invoice_period.subscription_id
        attempts = sorted(
            attempts_by_invoice.get(invoice_row.invoice_id, []),
            key=lambda a: (a.attempted_at, a.payment_attempt_id),
        )
        successes = [a for a in attempts if a.outcome == "succeeded"]
        if len(successes) > 1:
            err(f"invoice {invoice_row.invoice_id}: more than one successful payment attempt")
        if successes:
            first_success = successes[0]
            if any(a.attempted_at > first_success.attempted_at for a in attempts):
                err(f"invoice {invoice_row.invoice_id}: payment attempts after success")
        failures = [a for a in attempts if a.outcome == "failed"]
        if failures:
            earliest_attempt = attempts[0]
            if (
                earliest_attempt.attempted_at.date() != invoice_row.due_date
                or earliest_attempt.outcome != "failed"
            ):
                err(
                    f"invoice {invoice_row.invoice_id}: first failed attempt must occur on the "
                    "due date"
                )

        deadline = invoice_row.due_date + timedelta(days=grace_days)
        episode = episodes_by_sub.get(subscription_id)
        final_period_end = last_end_by_sub.get(subscription_id)
        is_final = invoice_period.end_date == final_period_end
        has_success = bool(successes)
        if episode is not None and episode.churn_type == "involuntary":
            if is_final:
                if has_success:
                    err(
                        f"invoice {invoice_row.invoice_id}: involuntary churn invoice must "
                        "be unpaid"
                    )
                if episode.effective_churn_date != deadline or invoice_period.end_date != deadline:
                    err(
                        f"invoice {invoice_row.invoice_id}: involuntary churn date must equal "
                        "dunning deadline"
                    )
        elif not has_success and deadline <= obs_end:
            err(
                f"invoice {invoice_row.invoice_id}: unpaid past dunning deadline without "
                "involuntary churn"
            )
        if (
            episode is not None
            and episode.churn_type == "voluntary"
            and is_final
            and not has_success
        ):
            err(f"invoice {invoice_row.invoice_id}: voluntary churn final invoice must be paid")

    # ------------------------------------------------------------------
    # Activity events
    # ------------------------------------------------------------------
    for activity_event in dataset.activity_events:
        if activity_event.event_type not in EVENT_TYPES:
            err(
                f"activity event {activity_event.event_id}: invalid event_type "
                f"{activity_event.event_type!r}"
            )
        if not _is_utc(activity_event.occurred_at):
            err(f"activity event {activity_event.event_id}: occurred_at is not UTC")
            continue
        event_day = activity_event.occurred_at.date()
        activity_account = accounts.get(activity_event.account_id)
        if activity_account is None:
            err(f"activity event {activity_event.event_id}: unknown account")
            continue
        if event_day < obs_start or event_day > obs_end:
            err(f"activity event {activity_event.event_id}: outside observation window")
        elif event_day < activity_account.created_at.date():
            err(f"activity event {activity_event.event_id}: before account creation")
        activity_user = (
            users.get(activity_event.user_id) if activity_event.user_id is not None else None
        )
        if activity_user is None:
            err(f"activity event {activity_event.event_id}: unknown or missing user")
        else:
            if activity_user.account_id != activity_event.account_id:
                err(f"activity event {activity_event.event_id}: user belongs to another account")
            if activity_user.created_at.date() > event_day:
                err(f"activity event {activity_event.event_id}: user not yet created")
            if (
                activity_user.deactivated_at is not None
                and event_day >= activity_user.deactivated_at.date()
            ):
                err(f"activity event {activity_event.event_id}: user already deactivated")
        if _period_covers(periods_by_account.get(activity_event.account_id, []), event_day) is None:
            err(f"activity event {activity_event.event_id}: account not active on {event_day}")

    # ------------------------------------------------------------------
    # Support tickets
    # ------------------------------------------------------------------
    for ticket in dataset.support_tickets:
        ticket_account = accounts.get(ticket.account_id)
        if ticket_account is None:
            err(f"ticket {ticket.ticket_id}: unknown account")
            continue
        if ticket.category not in TICKET_CATEGORY_NAMES:
            err(f"ticket {ticket.ticket_id}: invalid category {ticket.category!r}")
        if ticket.priority not in PRIORITIES:
            err(f"ticket {ticket.ticket_id}: invalid priority {ticket.priority!r}")
        if not _is_utc(ticket.created_at):
            err(f"ticket {ticket.ticket_id}: created_at is not UTC")
            continue
        created_day = ticket.created_at.date()
        if created_day < obs_start or created_day > obs_end:
            err(f"ticket {ticket.ticket_id}: created outside observation window")
        elif created_day < ticket_account.created_at.date():
            err(f"ticket {ticket.ticket_id}: created before account creation")
        if _period_covers(periods_by_account.get(ticket.account_id, []), created_day) is None:
            err(f"ticket {ticket.ticket_id}: account not active on creation date")
        if ticket.first_response_at is not None:
            if not _is_utc(ticket.first_response_at):
                err(f"ticket {ticket.ticket_id}: first_response_at is not UTC")
            elif ticket.first_response_at < ticket.created_at:
                err(f"ticket {ticket.ticket_id}: first_response_at before created_at")
            elif ticket.first_response_at > obs_end_ts:
                err(f"ticket {ticket.ticket_id}: first_response_at after observation end")
        if ticket.resolved_at is not None:
            if ticket.first_response_at is None:
                err(f"ticket {ticket.ticket_id}: resolved_at without first_response_at")
            if not _is_utc(ticket.resolved_at):
                err(f"ticket {ticket.ticket_id}: resolved_at is not UTC")
            elif ticket.resolved_at < ticket.created_at:
                err(f"ticket {ticket.ticket_id}: resolved_at before created_at")
            elif (
                ticket.first_response_at is not None
                and ticket.resolved_at < ticket.first_response_at
            ):
                err(f"ticket {ticket.ticket_id}: resolved_at before first_response_at")
            elif ticket.resolved_at > obs_end_ts:
                err(f"ticket {ticket.ticket_id}: resolved_at after observation end")

    if errors:
        raise DatasetValidationError(errors)
