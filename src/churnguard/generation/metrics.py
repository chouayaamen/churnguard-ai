"""Measurement and quality report for a generated dataset.

Everything here is computed from the in-memory generated rows, without
requiring the database. The report is used to validate the Phase 3 prototype:
row counts, events per active account-day, projected full-scale volume, a
rolling 60-day churn-prevalence proxy, and univariate overlap checks showing
that churn is learnable but not a deterministic function of a single feature.
"""

from __future__ import annotations

from collections import defaultdict
from datetime import date, timedelta
from typing import Any

from churnguard.config.models import GenerationConfig
from churnguard.generation.analysis import derive_churn_episodes
from churnguard.generation.records import GeneratedDataset, SubscriptionPeriodRow

FULL_SCALE_ACCOUNT_COUNT = 15_000
FULL_SCALE_HISTORY_MONTHS = 24
HORIZON_DAYS = 60

PROXY_FEATURES: tuple[str, ...] = (
    "logins_30d",
    "events_30d",
    "active_days_30d",
    "active_users_30d",
    "support_tickets_30d",
    "failed_payments_90d",
    "tenure_days",
)


def roc_auc(labels: list[int], scores: list[float]) -> float | None:
    """Compute ROC-AUC with tie handling (Mann-Whitney U); None for one class."""
    positives = sum(labels)
    negatives = len(labels) - positives
    if positives == 0 or negatives == 0:
        return None
    pairs = sorted(zip(scores, labels, strict=True), key=lambda pair: pair[0])
    rank_sum = 0.0
    index = 0
    total = len(pairs)
    while index < total:
        end = index
        while end < total and pairs[end][0] == pairs[index][0]:
            end += 1
        average_rank = (index + 1 + end) / 2.0
        positive_in_group = sum(1 for k in range(index, end) if pairs[k][1] == 1)
        rank_sum += positive_in_group * average_rank
        index = end
    u_statistic = rank_sum - positives * (positives + 1) / 2.0
    return u_statistic / (positives * negatives)


def _periods_by_account(dataset: GeneratedDataset) -> dict[int, list[SubscriptionPeriodRow]]:
    subscription_account = {
        subscription.subscription_id: subscription.account_id
        for subscription in dataset.subscriptions
    }
    grouped: dict[int, list[SubscriptionPeriodRow]] = defaultdict(list)
    for period in dataset.subscription_periods:
        grouped[subscription_account[period.subscription_id]].append(period)
    for periods in grouped.values():
        periods.sort(key=lambda item: item.start_date)
    return grouped


def _is_active(periods: list[SubscriptionPeriodRow], day: date) -> bool:
    return any(period.start_date <= day < period.end_date for period in periods)


def _active_account_day_count(dataset: GeneratedDataset) -> int:
    obs_start = dataset.observation_start_date
    obs_end = dataset.observation_end_date
    total = 0
    for account_id, periods in _periods_by_account(dataset).items():
        del account_id
        for period in periods:
            start = max(period.start_date, obs_start)
            end_exclusive = min(period.end_date, obs_end + timedelta(days=1))
            if end_exclusive > start:
                total += (end_exclusive - start).days
    return total


def lifecycle_summary(dataset: GeneratedDataset) -> dict[str, Any]:
    """Lifecycle and billing counts derived from generated rows."""
    episodes = derive_churn_episodes(dataset)
    episode_counts: dict[int, int] = defaultdict(int)
    for episode in episodes:
        episode_counts[episode.account_id] += 1
    first_period_by_sub: dict[int, SubscriptionPeriodRow] = {}
    for period in sorted(dataset.subscription_periods, key=lambda p: p.start_date):
        first_period_by_sub.setdefault(period.subscription_id, period)

    subscriptions_by_cycle: dict[str, int] = defaultdict(int)
    churned_by_cycle: dict[str, int] = defaultdict(int)
    for subscription in dataset.subscriptions:
        first_period = first_period_by_sub.get(subscription.subscription_id)
        cycle = first_period.price_ref[1] if first_period else "unknown"
        subscriptions_by_cycle[cycle] += 1
    for episode in episodes:
        first_period = first_period_by_sub.get(episode.subscription_id)
        cycle = first_period.price_ref[1] if first_period else "unknown"
        churned_by_cycle[cycle] += 1

    event_type_counts: dict[str, int] = defaultdict(int)
    for event in dataset.subscription_events:
        event_type_counts[event.event_type] += 1
    attempt_outcomes: dict[str, int] = defaultdict(int)
    for attempt in dataset.payment_attempts:
        attempt_outcomes[attempt.outcome] += 1

    reactivated_subscriptions = sum(
        1
        for subscription in dataset.subscriptions
        if subscription.reactivated_from_subscription_id is not None
    )
    return {
        "accounts": len(dataset.accounts),
        "users": len(dataset.account_users),
        "subscriptions": len(dataset.subscriptions),
        "churned_subscriptions": len(episodes),
        "voluntary_churn_episodes": sum(1 for e in episodes if e.churn_type == "voluntary"),
        "involuntary_churn_episodes": sum(1 for e in episodes if e.churn_type == "involuntary"),
        "accounts_with_multiple_churn_episodes": sum(
            1 for count in episode_counts.values() if count > 1
        ),
        "reactivated_subscriptions": reactivated_subscriptions,
        "subscription_events_by_type": dict(sorted(event_type_counts.items())),
        "cancel_to_churn_ratio": (
            round(event_type_counts.get("cancellation_requested", 0) / len(episodes), 4)
            if episodes
            else None
        ),
        "billing_cycles": {
            cycle: {
                "subscriptions": subscriptions_by_cycle.get(cycle, 0),
                "churned_subscriptions": churned_by_cycle.get(cycle, 0),
            }
            for cycle in ("monthly", "annual")
        },
        "periods": len(dataset.subscription_periods),
        "invoices": len(dataset.invoices),
        "payment_attempts": len(dataset.payment_attempts),
        "payment_attempts_by_outcome": dict(sorted(attempt_outcomes.items())),
        "failed_payment_attempt_rate": (
            round(attempt_outcomes.get("failed", 0) / len(dataset.payment_attempts), 4)
            if dataset.payment_attempts
            else 0.0
        ),
        "support_tickets": len(dataset.support_tickets),
        "activity_events": len(dataset.activity_events),
    }


def rolling_60d_churn_prevalence(dataset: GeneratedDataset) -> dict[str, Any]:
    """Daily pseudo-snapshot estimate of the 60-day churn rate.

    For every day ``d`` whose full 60-day future window is observable
    (``d + 60 <= observation_end``), every account active on ``d`` counts once:
    positive when an effective churn date falls in ``(d, d + 60]``, negative
    otherwise. This is a generator-calibration proxy, not the Phase 5 label
    table.
    """
    obs_start = dataset.observation_start_date
    obs_end = dataset.observation_end_date
    horizon = timedelta(days=HORIZON_DAYS)
    last_start = obs_end - horizon
    if last_start < obs_start:
        return {
            "estimated_prevalence": None,
            "observations": 0,
            "positives": 0,
            "full_window_start_dates": 0,
            "note": "observation window shorter than 60 days",
        }

    periods_by_account = _periods_by_account(dataset)
    churn_dates_by_account: dict[int, list[date]] = defaultdict(list)
    for episode in derive_churn_episodes(dataset):
        churn_dates_by_account[episode.account_id].append(episode.effective_churn_date)
    for dates in churn_dates_by_account.values():
        dates.sort()

    observations = 0
    positives = 0
    date_count = 0
    current = obs_start
    while current <= last_start:
        date_count += 1
        window_end = current + horizon
        for account in dataset.accounts:
            if account.created_at.date() > current:
                continue
            if not _is_active(periods_by_account.get(account.account_id, []), current):
                continue
            observations += 1
            churn_dates = churn_dates_by_account.get(account.account_id, [])
            if any(current < churn_date <= window_end for churn_date in churn_dates):
                positives += 1
        current += timedelta(days=1)

    return {
        "estimated_prevalence": round(positives / observations, 4) if observations else None,
        "observations": observations,
        "positives": positives,
        "full_window_start_dates": date_count,
        "note": (
            "Daily overlapping pseudo-snapshot estimate from generated lifecycle; "
            "annual renewals only occur when the observation window reaches them."
        ),
    }


def proxy_snapshot_overlap_metrics(
    dataset: GeneratedDataset, sample_interval_days: int = 7
) -> dict[str, Any]:
    """Compute pseudo-snapshot features and univariate AUCs for overlap checks.

    Weekly snapshot dates are sampled where a full 60-day future window is
    observable. Features approximate the planned Phase 5 snapshots using only
    activity/ticket/payment information on or before each date.
    """
    obs_start = dataset.observation_start_date
    obs_end = dataset.observation_end_date
    horizon = timedelta(days=HORIZON_DAYS)
    last_start = obs_end - horizon
    snapshot_dates: list[date] = []
    current = obs_start + timedelta(days=sample_interval_days)
    while current <= last_start:
        snapshot_dates.append(current)
        current += timedelta(days=sample_interval_days)
    if not snapshot_dates:
        return {
            "snapshot_dates": 0,
            "rows": 0,
            "positives": 0,
            "negatives": 0,
            "features": {},
            "max_abs_auc": None,
        }

    periods_by_account = _periods_by_account(dataset)
    episodes = derive_churn_episodes(dataset)
    churn_dates_by_account: dict[int, list[date]] = defaultdict(list)
    for episode in episodes:
        churn_dates_by_account[episode.account_id].append(episode.effective_churn_date)

    # account-day usage summaries: (day, total_events, logins, users)
    raw_usage: dict[tuple[int, date], list[Any]] = defaultdict(lambda: [0, 0, set()])
    for event in dataset.activity_events:
        day = event.occurred_at.date()
        entry = raw_usage[(event.account_id, day)]
        entry[0] += 1
        if event.event_type == "login":
            entry[1] += 1
        if event.user_id is not None:
            entry[2].add(event.user_id)
    usage_by_account: dict[int, list[tuple[date, int, int, frozenset[int]]]] = defaultdict(list)
    for (account_id, day), (total, logins, users) in sorted(raw_usage.items()):
        usage_by_account[account_id].append((day, int(total), int(logins), frozenset(users)))

    ticket_dates_by_account: dict[int, list[date]] = defaultdict(list)
    for ticket in dataset.support_tickets:
        ticket_dates_by_account[ticket.account_id].append(ticket.created_at.date())

    invoice_period = {invoice.invoice_id: invoice.period_id for invoice in dataset.invoices}
    period_subscription = {
        period.period_id: period.subscription_id for period in dataset.subscription_periods
    }
    subscription_account = {
        subscription.subscription_id: subscription.account_id
        for subscription in dataset.subscriptions
    }
    failed_dates_by_account: dict[int, list[date]] = defaultdict(list)
    for attempt in dataset.payment_attempts:
        if attempt.outcome != "failed":
            continue
        invoice_id = attempt.invoice_id
        period_id = invoice_period.get(invoice_id)
        if period_id is None:
            continue
        subscription_id = period_subscription.get(period_id)
        if subscription_id is None:
            continue
        failed_account_id = subscription_account.get(subscription_id)
        if failed_account_id is not None:
            failed_dates_by_account[failed_account_id].append(attempt.attempted_at.date())

    rows: list[dict[str, float | int]] = []
    for snapshot_date in snapshot_dates:
        window_30_start = snapshot_date - timedelta(days=30)
        window_90_start = snapshot_date - timedelta(days=90)
        window_end = snapshot_date + horizon
        for account in dataset.accounts:
            account_id = account.account_id
            if account.created_at.date() > snapshot_date:
                continue
            if not _is_active(periods_by_account.get(account_id, []), snapshot_date):
                continue
            churned = any(
                snapshot_date < churn_date <= window_end
                for churn_date in churn_dates_by_account.get(account_id, [])
            )
            events_30d = 0
            logins_30d = 0
            active_days_30d = 0
            active_users: set[int] = set()
            for day, total, logins, users in usage_by_account.get(account_id, []):
                if window_30_start < day <= snapshot_date:
                    events_30d += total
                    logins_30d += logins
                    active_days_30d += 1
                    active_users.update(users)
            tickets_30d = sum(
                1
                for ticket_day in ticket_dates_by_account.get(account_id, [])
                if window_30_start < ticket_day <= snapshot_date
            )
            failed_90d = sum(
                1
                for attempt_day in failed_dates_by_account.get(account_id, [])
                if window_90_start < attempt_day <= snapshot_date
            )
            rows.append(
                {
                    "label": 1 if churned else 0,
                    "logins_30d": logins_30d,
                    "events_30d": events_30d,
                    "active_days_30d": active_days_30d,
                    "active_users_30d": len(active_users),
                    "support_tickets_30d": tickets_30d,
                    "failed_payments_90d": failed_90d,
                    "tenure_days": (snapshot_date - account.created_at.date()).days,
                }
            )

    labels = [int(row["label"]) for row in rows]
    positives = sum(labels)
    feature_summary: dict[str, dict[str, float | None]] = {}
    for feature in PROXY_FEATURES:
        scores = [float(row[feature]) for row in rows]
        auc = roc_auc(labels, scores)
        if auc is None:
            feature_summary[feature] = {"auc": None, "abs_auc": None}
            continue
        positives_values = [
            score for score, label in zip(scores, labels, strict=True) if label == 1
        ]
        negatives_values = [
            score for score, label in zip(scores, labels, strict=True) if label == 0
        ]
        feature_summary[feature] = {
            "auc": round(auc, 4),
            "abs_auc": round(max(auc, 1.0 - auc), 4),
            "positive_mean": round(sum(positives_values) / len(positives_values), 4),
            "negative_mean": round(sum(negatives_values) / len(negatives_values), 4),
        }
    abs_aucs = [
        float(values["abs_auc"])
        for values in feature_summary.values()
        if values["abs_auc"] is not None
    ]
    return {
        "snapshot_dates": len(snapshot_dates),
        "rows": len(rows),
        "positives": positives,
        "negatives": len(rows) - positives,
        "features": feature_summary,
        "max_abs_auc": round(max(abs_aucs), 4) if abs_aucs else None,
        "min_abs_auc": round(min(abs_aucs), 4) if abs_aucs else None,
    }


def build_report(dataset: GeneratedDataset, config: GenerationConfig) -> dict[str, Any]:
    """Build the complete measurement/quality report for the dataset."""
    counts = dataset.row_counts()
    accounts = len(dataset.accounts)
    active_account_days = _active_account_day_count(dataset)
    window_days = (dataset.observation_end_date - dataset.observation_start_date).days + 1
    events = len(dataset.activity_events)
    events_per_active_day = round(events / active_account_days, 4) if active_account_days else 0.0
    history_months = config.history_months
    account_scale = FULL_SCALE_ACCOUNT_COUNT / accounts
    month_scale = FULL_SCALE_HISTORY_MONTHS / history_months
    scale_factor = account_scale * month_scale
    projected_active_account_days = round(active_account_days * scale_factor)
    projected_events = round(events_per_active_day * projected_active_account_days)
    tickets_per_active_day = (
        counts["support_tickets"] / active_account_days if active_account_days else 0.0
    )
    projected_tickets = round(tickets_per_active_day * projected_active_account_days)
    # Stock tables scale with accounts; recurring flow tables scale with
    # account-months (approximate for annual billing; see note below).
    projected_counts = {
        "accounts": FULL_SCALE_ACCOUNT_COUNT,
        "account_users": round(counts["account_users"] * account_scale),
        "subscriptions": round(counts["subscriptions"] * account_scale),
        "subscription_periods": round(counts["subscription_periods"] * scale_factor),
        "subscription_events": round(counts["subscription_events"] * scale_factor),
        "activity_events": projected_events,
        "support_tickets": projected_tickets,
        "invoices": round(counts["invoices"] * scale_factor),
        "payment_attempts": round(counts["payment_attempts"] * scale_factor),
    }

    lifecycle = lifecycle_summary(dataset)
    prevalence = rolling_60d_churn_prevalence(dataset)
    overlap = proxy_snapshot_overlap_metrics(dataset)
    return {
        "seed": dataset.seed,
        "config_hash": dataset.config_hash,
        "generator_version": dataset.generator_version,
        "observation_start_date": dataset.observation_start_date.isoformat(),
        "observation_end_date": dataset.observation_end_date.isoformat(),
        "account_count": accounts,
        "history_months": history_months,
        "row_counts": counts,
        "content_hash": dataset.content_hash(),
        "lifecycle": lifecycle,
        "engagement": {
            "observation_window_days": window_days,
            "active_account_days": active_account_days,
            "average_active_accounts": round(active_account_days / window_days, 2),
            "events_per_active_account_day": events_per_active_day,
            "events_per_account": round(events / accounts, 2) if accounts else 0.0,
            "events_per_account_month": round(events / (accounts * history_months), 2)
            if accounts
            else 0.0,
        },
        "label_proxy": {
            **prevalence,
            "target_60d_prevalence": config.generation.churn_prevalence_60d_target,
        },
        "proxy_snapshot_overlap": overlap,
        "projection_to_full_scale": {
            "target_accounts": FULL_SCALE_ACCOUNT_COUNT,
            "target_history_months": FULL_SCALE_HISTORY_MONTHS,
            "scale_factor": round(scale_factor, 4),
            "active_account_days": projected_active_account_days,
            "row_counts": projected_counts,
            "note": (
                "Stock tables (accounts, users, subscriptions) scale with account count; "
                "recurring flow tables scale with account-months from the prototype "
                "measurement. Annual-billing period counts and reactivations are approximate; "
                "confirm with the Phase 4 full run."
            ),
        },
    }
