"""Synthetic InsightFlow longitudinal data generator.

Model summary
-------------
- Accounts are acquired (staggered, lightly seasonal) across the observation
  window and exist from creation until the end of the window or until churn
  and a possible later reactivation.
- Each account has a latent dynamic behavior state drawn from seven profiles.
  Profiles switch on a review interval through a Markov transition matrix; an
  AR(1) log-engagement process adds daily noise and each profile has a gradual
  log trend. The latent state drives daily product activity and support-ticket
  intensity, and is never written to the database.
- Voluntary churn is decided at a renewal boundary using a probabilistic
  hazard that depends on the latent engagement decline, recent support
  tickets, failed payment attempts in the current period, tenure, plan,
  company size, billing cycle, and logistic noise. A cancellation request is
  emitted beforehand and may be revoked, in which case the subscription renews.
- Involuntary churn occurs when dunning is exhausted (failed invoice plus all
  retries failing before the grace deadline).
- Reactivation is a new subscription linked to the churned subscription.
"""

from __future__ import annotations

import hashlib
import json
import math
from calendar import monthrange
from collections.abc import Sequence
from dataclasses import dataclass
from datetime import UTC, date, datetime, timedelta
from decimal import Decimal
from typing import Any, cast

import numpy as np
import numpy.typing as npt
from faker import Faker

from churnguard import __version__
from churnguard.config.models import (
    ActivityEventType,
    BillingCycle,
    CompanySize,
    GenerationConfig,
    PlanCode,
    ProfileName,
    ProfileParams,
)
from churnguard.db.catalog import CatalogConfig
from churnguard.generation.records import (
    AccountRow,
    AccountUserRow,
    ActivityEventRow,
    GeneratedDataset,
    InvoiceRow,
    PaymentAttemptRow,
    PriceRef,
    SubscriptionEventRow,
    SubscriptionPeriodRow,
    SubscriptionRow,
    SupportTicketRow,
)

SYNTHETIC_SOURCE_NAME = "insightflow_synthetic_generator"

EVENT_TYPES: tuple[ActivityEventType, ...] = (
    "login",
    "dashboard_viewed",
    "dashboard_created",
    "report_generated",
    "report_exported",
    "kpi_viewed",
    "data_source_connected",
    "collaboration_action",
)

PROFILE_ORDER: tuple[ProfileName, ...] = (
    "onboarding",
    "highly_engaged",
    "stable_moderate",
    "low_adoption",
    "declining",
    "expanding",
    "support_friction",
)

PLAN_ORDER: tuple[PlanCode, ...] = ("starter", "professional", "enterprise")
BILLING_CYCLE_ORDER: tuple[BillingCycle, ...] = ("monthly", "annual")

TICKET_CATEGORIES: tuple[tuple[str, float], ...] = (
    ("technical_issue", 0.34),
    ("how_to", 0.24),
    ("integration", 0.12),
    ("billing", 0.11),
    ("performance", 0.08),
    ("account_access", 0.06),
    ("other", 0.05),
)
PRIORITY_WEIGHTS_BASE: tuple[tuple[str, float], ...] = (
    ("low", 0.22),
    ("medium", 0.46),
    ("high", 0.23),
    ("urgent", 0.09),
)
PRIORITY_WEIGHTS_FRICTION: tuple[tuple[str, float], ...] = (
    ("low", 0.08),
    ("medium", 0.32),
    ("high", 0.40),
    ("urgent", 0.20),
)
FIRST_RESPONSE_MINUTES: dict[str, tuple[int, int]] = {
    "low": (30, 600),
    "medium": (15, 360),
    "high": (5, 120),
    "urgent": (2, 45),
}
HANDLE_MINUTES_AFTER_RESPONSE: dict[str, tuple[int, int]] = {
    "low": (120, 2880),
    "medium": (60, 1440),
    "high": (30, 720),
    "urgent": (15, 240),
}
ROLE_WEIGHTS: tuple[tuple[str, float], ...] = (
    ("admin", 0.15),
    ("editor", 0.35),
    ("viewer", 0.50),
)
FAILURE_REASONS: tuple[tuple[str, float], ...] = (
    ("insufficient_funds", 0.42),
    ("card_declined", 0.28),
    ("card_expired", 0.18),
    ("bank_rejected", 0.12),
)
VOLUNTARY_REASONS: tuple[tuple[str, float], ...] = (
    ("price_value", 0.30),
    ("competitor", 0.25),
    ("missing_features", 0.20),
    ("business_closed", 0.15),
    ("project_ended", 0.10),
)

USER_DEACTIVATION_PROBABILITY_PER_MONTH = 0.015
USER_ACTIVITY_WEIGHT_LOG_SIGMA = 0.6
MAX_REACTIVATIONS_PER_ACCOUNT = 2


def _choose[T: str](rng: np.random.Generator, options: Sequence[T], weights: Sequence[float]) -> T:
    """Weighted categorical draw using a NumPy generator."""
    probabilities = np.asarray(weights, dtype=float)
    probabilities = probabilities / probabilities.sum()
    index = int(rng.choice(len(options), p=probabilities))
    return options[index]


def add_months(value: date, months: int) -> date:
    """Add calendar months, clamping the day to the target month's length."""
    month_index = value.month - 1 + months
    year = value.year + month_index // 12
    month = month_index % 12 + 1
    day = min(value.day, monthrange(year, month)[1])
    return date(year, month, day)


def _day_start(value: date) -> datetime:
    return datetime(value.year, value.month, value.day, tzinfo=UTC)


def _timestamp(value: date, seconds: int = 0) -> datetime:
    return _day_start(value) + timedelta(seconds=seconds)


def _sigmoid(value: float) -> float:
    if value >= 0:
        z = math.exp(-value)
        return 1.0 / (1.0 + z)
    z = math.exp(value)
    return z / (1.0 + z)


@dataclass(frozen=True, slots=True)
class _UserState:
    user_id: int
    created_date: date
    deactivated_date: date | None
    weight: float


@dataclass(slots=True)
class _EngagementState:
    profile_idx: int
    days_in_profile: int
    ar_state: float
    engagement_component: float
    tickets: list[tuple[date, str]]


@dataclass(frozen=True, slots=True)
class _ChurnDecision:
    requested: bool
    revoked: bool
    reason: str | None


class _DatasetBuilder:
    """Allocates deterministic IDs and appends rows to the dataset."""

    def __init__(self, dataset: GeneratedDataset, start_ids: dict[str, int] | None = None) -> None:
        self.dataset = dataset
        self._next: dict[str, int] = {
            "account": 1,
            "user": 1,
            "subscription": 1,
            "period": 1,
            "subscription_event": 1,
            "activity_event": 1,
            "ticket": 1,
            "invoice": 1,
            "payment_attempt": 1,
        }
        if start_ids is not None:
            self._next.update(start_ids)

    @property
    def next_ids(self) -> dict[str, int]:
        """Next unused ID per entity, for continuing generation in another chunk."""
        return dict(self._next)

    def _take(self, name: str) -> int:
        value = self._next[name]
        self._next[name] = value + 1
        return value

    def add_account(
        self,
        *,
        company_name: str,
        industry: str,
        company_size: str,
        country_code: str,
        created_at: datetime,
    ) -> int:
        account_id = self._take("account")
        self.dataset.accounts.append(
            AccountRow(
                account_id=account_id,
                company_name=company_name,
                industry=industry,
                company_size=company_size,
                country_code=country_code,
                created_at=created_at,
                source_name=SYNTHETIC_SOURCE_NAME,
            )
        )
        return account_id

    def add_user(
        self,
        account_id: int,
        role: str,
        created_at: datetime,
        deactivated_at: datetime | None,
    ) -> int:
        user_id = self._take("user")
        self.dataset.account_users.append(
            AccountUserRow(
                user_id=user_id,
                account_id=account_id,
                role=role,
                created_at=created_at,
                deactivated_at=deactivated_at,
            )
        )
        return user_id

    def add_subscription(
        self, account_id: int, reactivated_from: int | None, created_at: datetime
    ) -> int:
        subscription_id = self._take("subscription")
        self.dataset.subscriptions.append(
            SubscriptionRow(
                subscription_id=subscription_id,
                account_id=account_id,
                reactivated_from_subscription_id=reactivated_from,
                created_at=created_at,
            )
        )
        return subscription_id

    def add_period(
        self,
        subscription_id: int,
        price_ref: PriceRef,
        start_date: date,
        end_date: date,
        start_reason: str,
    ) -> int:
        period_id = self._take("period")
        self.dataset.subscription_periods.append(
            SubscriptionPeriodRow(
                period_id=period_id,
                subscription_id=subscription_id,
                price_ref=price_ref,
                start_date=start_date,
                end_date=end_date,
                start_reason=start_reason,
            )
        )
        return period_id

    def add_event(
        self,
        subscription_id: int,
        event_type: str,
        occurred_at: datetime,
        effective_date: date | None,
        old_price_ref: PriceRef | None,
        new_price_ref: PriceRef | None,
        metadata: dict[str, Any] | None = None,
    ) -> int:
        event_id = self._take("subscription_event")
        self.dataset.subscription_events.append(
            SubscriptionEventRow(
                event_id=event_id,
                subscription_id=subscription_id,
                event_type=event_type,
                occurred_at=occurred_at,
                effective_date=effective_date,
                old_price_ref=old_price_ref,
                new_price_ref=new_price_ref,
                metadata=dict(metadata or {}),
            )
        )
        return event_id

    def add_activity(
        self, account_id: int, user_id: int, event_type: str, occurred_at: datetime
    ) -> int:
        event_id = self._take("activity_event")
        self.dataset.activity_events.append(
            ActivityEventRow(
                event_id=event_id,
                account_id=account_id,
                user_id=user_id,
                event_type=event_type,
                occurred_at=occurred_at,
            )
        )
        return event_id

    def add_ticket(
        self,
        account_id: int,
        category: str,
        priority: str,
        created_at: datetime,
        first_response_at: datetime | None,
        resolved_at: datetime | None,
    ) -> int:
        ticket_id = self._take("ticket")
        self.dataset.support_tickets.append(
            SupportTicketRow(
                ticket_id=ticket_id,
                account_id=account_id,
                category=category,
                priority=priority,
                created_at=created_at,
                first_response_at=first_response_at,
                resolved_at=resolved_at,
            )
        )
        return ticket_id

    def add_invoice(
        self,
        period_id: int,
        invoice_date: date,
        due_date: date,
        amount: Decimal,
        currency: str,
    ) -> int:
        invoice_id = self._take("invoice")
        self.dataset.invoices.append(
            InvoiceRow(
                invoice_id=invoice_id,
                period_id=period_id,
                invoice_date=invoice_date,
                due_date=due_date,
                amount=amount,
                currency=currency,
            )
        )
        return invoice_id

    def add_payment_attempt(
        self,
        invoice_id: int,
        attempted_at: datetime,
        amount: Decimal,
        outcome: str,
        failure_reason: str | None,
    ) -> int:
        attempt_id = self._take("payment_attempt")
        self.dataset.payment_attempts.append(
            PaymentAttemptRow(
                payment_attempt_id=attempt_id,
                invoice_id=invoice_id,
                attempted_at=attempted_at,
                amount=amount,
                outcome=outcome,
                failure_reason=failure_reason,
            )
        )
        return attempt_id


class _AccountSimulator:
    """Simulates the full lifecycle, behavior, and billing of one account."""

    def __init__(
        self,
        builder: _DatasetBuilder,
        config: GenerationConfig,
        catalog: CatalogConfig,
        faker: Faker,
    ) -> None:
        self.builder = builder
        self.config = config
        self.catalog = catalog
        self.faker = faker
        self.obs_end = config.observation_end_date
        params = config.generation
        self.params = params
        self.behavior = params.behavior
        self.churn_cfg = params.churn
        self.payments_cfg = params.payments
        self.reactivation_cfg = params.reactivation
        self.plan_changes = params.plan_changes
        self.profile_index = {name: i for i, name in enumerate(PROFILE_ORDER)}
        self.profile_params: list[ProfileParams] = [
            self.behavior.profiles[name] for name in PROFILE_ORDER
        ]
        self.activity_multiplier = np.array(
            [p.activity_multiplier for p in self.profile_params], dtype=float
        )
        self.engagement_trend = np.array(
            [p.log_engagement_trend_per_day for p in self.profile_params], dtype=float
        )
        self.ticket_probability = np.array(
            [p.support_ticket_probability_per_day for p in self.profile_params], dtype=float
        )
        self.payment_failure_mult = np.array(
            [p.payment_failure_multiplier for p in self.profile_params], dtype=float
        )
        self.churn_offset = np.array(
            [p.churn_logit_offset for p in self.profile_params], dtype=float
        )
        mix_rows: list[list[float]] = []
        for profile in self.profile_params:
            mix_rows.append([float(profile.event_mix[event_type]) for event_type in EVENT_TYPES])
        self.event_mix: npt.NDArray[np.float64] = np.asarray(mix_rows, dtype=np.float64)
        self.event_mix = self.event_mix / self.event_mix.sum(axis=1, keepdims=True)
        self.transitions = np.zeros((len(PROFILE_ORDER), len(PROFILE_ORDER)), dtype=float)
        for source, row in self.behavior.transitions.items():
            source_idx = self.profile_index[source]
            total = sum(row.values())
            for destination, probability in row.items():
                self.transitions[source_idx, self.profile_index[destination]] = probability / total
        self.weekday_multipliers = np.array(self.behavior.weekday_event_multipliers, dtype=float)
        self.month_multipliers = np.array(self.behavior.month_event_multipliers, dtype=float)
        mix = self.behavior.reactivation_profile_mix
        self.reactivation_options: list[ProfileName] = [
            name for name in PROFILE_ORDER if name in mix
        ]
        self.reactivation_weights = [float(mix[name]) for name in self.reactivation_options]

    # ------------------------------------------------------------------
    # Entry point
    # ------------------------------------------------------------------
    def simulate(self, account_id: int, start_date: date) -> None:
        rng = np.random.default_rng(np.random.SeedSequence([self.config.seed, account_id]))
        business = self.config.business
        company_size = _choose(
            rng, list(business.company_sizes), list(business.company_sizes.values())
        )
        industry = _choose(rng, list(business.industries), list(business.industries.values()))
        country = _choose(rng, list(business.countries), list(business.countries.values()))
        self.faker.seed_instance(int(rng.integers(0, 2**31 - 1)))
        company_name = self.faker.company()
        created_at = _day_start(start_date)
        self.builder.add_account(
            company_name=company_name,
            industry=industry,
            company_size=company_size,
            country_code=country,
            created_at=created_at,
        )
        plan_code = _choose(
            rng,
            PLAN_ORDER,
            [business.plan_mix[company_size][plan] for plan in PLAN_ORDER],
        )
        billing_cycle = _choose(
            rng,
            BILLING_CYCLE_ORDER,
            [business.billing_cycle_mix[company_size][cycle] for cycle in BILLING_CYCLE_ORDER],
        )
        users = self._create_users(account_id, start_date, rng, company_size, plan_code)
        account_activity_log_factor = float(
            rng.normal(0.0, self.behavior.account_activity_log_sigma)
        )
        payment_friction = float(
            math.exp(rng.normal(0.0, self.payments_cfg.account_friction_sigma))
        )

        subscription_start = start_date
        reactivated_from: int | None = None
        current_plan = plan_code
        current_cycle = billing_cycle
        reactivations = 0

        while True:
            if reactivated_from is None:
                profile_idx = self.profile_index[self.behavior.new_account_profile]
                first_reason = "new"
            else:
                chosen_profile = _choose(rng, self.reactivation_options, self.reactivation_weights)
                profile_idx = self.profile_index[chosen_profile]
                first_reason = "reactivation"

            subscription_id = self.builder.add_subscription(
                account_id, reactivated_from, _day_start(subscription_start)
            )
            state = _EngagementState(
                profile_idx=profile_idx,
                days_in_profile=0,
                ar_state=float(rng.normal(0.0, self.behavior.daily_log_engagement_sigma)),
                engagement_component=0.0,
                tickets=[],
            )
            initial_anchor_log = math.log(self.profile_params[profile_idx].activity_multiplier)
            period_start = subscription_start
            period_index = 0
            pending_start_reason = first_reason
            pending_old_price_ref: PriceRef | None = None
            subscription_churn_date: date | None = None

            while period_start <= self.obs_end:
                price = self.catalog.price_for(current_plan, current_cycle, period_start)
                price_ref: PriceRef = (current_plan, current_cycle, price.effective_from)
                term_months = 1 if current_cycle == "monthly" else 12
                term_end = add_months(period_start, term_months)
                start_reason = pending_start_reason

                invoice_date = period_start
                due_date = period_start + timedelta(days=self.payments_cfg.due_days_after_invoice)
                attempts, has_success, deadline = self._schedule_payments(
                    rng, invoice_date, due_date, profile_idx, payment_friction
                )
                involuntary = (not has_success) and deadline <= self.obs_end
                period_end = deadline if involuntary else term_end

                period_id = self.builder.add_period(
                    subscription_id, price_ref, period_start, period_end, start_reason
                )
                invoice_id = self.builder.add_invoice(
                    period_id,
                    invoice_date,
                    due_date,
                    price.amount,
                    self.catalog.currency,
                )
                for attempt_date, outcome, failure_reason in attempts:
                    if attempt_date <= self.obs_end:
                        self.builder.add_payment_attempt(
                            invoice_id,
                            _day_start(attempt_date),
                            price.amount,
                            outcome,
                            failure_reason,
                        )

                if period_index == 0:
                    self.builder.add_event(
                        subscription_id,
                        "subscription_started",
                        _day_start(period_start),
                        None,
                        None,
                        price_ref,
                        {},
                    )
                else:
                    event_type = {
                        "renewal": "renewed",
                        "upgrade": "upgraded",
                        "downgrade": "downgraded",
                    }[start_reason]
                    old_ref = (
                        pending_old_price_ref if start_reason in ("upgrade", "downgrade") else None
                    )
                    self.builder.add_event(
                        subscription_id,
                        event_type,
                        _day_start(period_start),
                        period_start,
                        old_ref,
                        price_ref,
                        {},
                    )

                failed_attempt_dates = [a[0] for a in attempts if a[1] == "failed"]

                if involuntary:
                    decision = self._simulate_period_days(
                        rng=rng,
                        subscription_id=subscription_id,
                        account_id=account_id,
                        users=users,
                        state=state,
                        account_activity_log_factor=account_activity_log_factor,
                        initial_anchor_log=initial_anchor_log,
                        plan_code=current_plan,
                        company_size=company_size,
                        billing_cycle=current_cycle,
                        account_start_date=start_date,
                        start_day=period_start,
                        end_day=min(deadline - timedelta(days=1), self.obs_end),
                        request_date=None,
                        term_end=term_end,
                        failed_attempt_dates=failed_attempt_dates,
                    )
                    self.builder.add_event(
                        subscription_id,
                        "churned",
                        _day_start(deadline),
                        deadline,
                        None,
                        None,
                        {"churn_type": "involuntary", "primary_reason": "payment_failure"},
                    )
                    subscription_churn_date = deadline
                    break

                period_length_days = (term_end - period_start).days
                if current_cycle == "monthly":
                    max_notice = max(
                        1, min(self.churn_cfg.monthly_notice_max_days, period_length_days - 1)
                    )
                    notice_days = int(rng.integers(1, max_notice + 1))
                else:
                    low_notice = min(
                        self.churn_cfg.annual_notice_min_days, max(1, period_length_days - 1)
                    )
                    high_notice = min(
                        self.churn_cfg.annual_notice_max_days, max(1, period_length_days - 1)
                    )
                    high_notice = max(low_notice, high_notice)
                    notice_days = int(rng.integers(low_notice, high_notice + 1))
                request_date = term_end - timedelta(days=notice_days)

                end_day = min(term_end - timedelta(days=1), self.obs_end)
                decision = self._simulate_period_days(
                    rng=rng,
                    subscription_id=subscription_id,
                    account_id=account_id,
                    users=users,
                    state=state,
                    account_activity_log_factor=account_activity_log_factor,
                    initial_anchor_log=initial_anchor_log,
                    plan_code=current_plan,
                    company_size=company_size,
                    billing_cycle=current_cycle,
                    account_start_date=start_date,
                    start_day=period_start,
                    end_day=end_day,
                    request_date=request_date if request_date <= self.obs_end else None,
                    term_end=term_end,
                    failed_attempt_dates=failed_attempt_dates,
                )

                if term_end <= self.obs_end:
                    if decision is not None and decision.requested and not decision.revoked:
                        self.builder.add_event(
                            subscription_id,
                            "churned",
                            _day_start(term_end),
                            term_end,
                            None,
                            None,
                            {
                                "churn_type": "voluntary",
                                "primary_reason": decision.reason or "price_value",
                            },
                        )
                        subscription_churn_date = term_end
                        break
                    next_plan, next_reason = self._decide_plan_change(
                        rng, current_plan, current_cycle, state.profile_idx, len(users)
                    )
                    pending_old_price_ref = (
                        price_ref if next_reason in ("upgrade", "downgrade") else None
                    )
                    pending_start_reason = next_reason
                    current_plan = next_plan
                    period_start = term_end
                    period_index += 1
                    continue
                break

            if (
                subscription_churn_date is not None
                and subscription_churn_date < self.obs_end
                and reactivations < MAX_REACTIVATIONS_PER_ACCOUNT
                and rng.random() < self.reactivation_cfg.probability
            ):
                gap_days = int(
                    rng.integers(
                        self.reactivation_cfg.min_gap_days,
                        self.reactivation_cfg.max_gap_days + 1,
                    )
                )
                reactivation_date = subscription_churn_date + timedelta(days=gap_days)
                if reactivation_date <= self.obs_end:
                    reactivated_from = subscription_id
                    subscription_start = reactivation_date
                    reactivations += 1
                    continue
            break

    # ------------------------------------------------------------------
    # Users
    # ------------------------------------------------------------------
    def _create_users(
        self,
        account_id: int,
        start_date: date,
        rng: np.random.Generator,
        company_size: CompanySize,
        plan_code: PlanCode,
    ) -> list[_UserState]:
        business = self.config.business
        low, high = business.user_count_ranges[company_size]
        user_count = int(rng.integers(low, high + 1))
        plan = self.catalog.plan_for(plan_code)
        if plan.max_users is not None:
            user_count = min(user_count, plan.max_users)
        user_count = max(1, user_count)

        months_remaining = (self.obs_end.year - start_date.year) * 12 + (
            self.obs_end.month - start_date.month
        )
        role_names = [role for role, _ in ROLE_WEIGHTS]
        role_weights = [weight for _, weight in ROLE_WEIGHTS]
        users: list[_UserState] = []
        created_at = _day_start(start_date)
        for index in range(user_count):
            role = "admin" if index == 0 else _choose(rng, role_names, role_weights)
            deactivated_at: datetime | None = None
            deactivated_date: date | None = None
            if index > 0 and months_remaining >= 1:
                for month in range(1, months_remaining + 1):
                    if rng.random() < USER_DEACTIVATION_PROBABILITY_PER_MONTH:
                        candidate = add_months(start_date, month)
                        if candidate <= self.obs_end:
                            deactivated_date = candidate
                            deactivated_at = _day_start(candidate)
                        break
            user_id = self.builder.add_user(account_id, role, created_at, deactivated_at)
            weight = float(math.exp(rng.normal(0.0, USER_ACTIVITY_WEIGHT_LOG_SIGMA)))
            if index == 0:
                weight *= 1.4
            users.append(
                _UserState(
                    user_id=user_id,
                    created_date=start_date,
                    deactivated_date=deactivated_date,
                    weight=weight,
                )
            )
        return users

    # ------------------------------------------------------------------
    # Payments
    # ------------------------------------------------------------------
    def _schedule_payments(
        self,
        rng: np.random.Generator,
        invoice_date: date,
        due_date: date,
        profile_idx: int,
        payment_friction: float,
    ) -> tuple[list[tuple[date, str, str | None]], bool, date]:
        cfg = self.payments_cfg
        p_fail = (
            cfg.base_failure_probability
            * float(self.payment_failure_mult[profile_idx])
            * payment_friction
        )
        p_fail = min(max(p_fail, 0.0), 0.85)
        deadline = due_date + timedelta(days=cfg.dunning_grace_days)

        if rng.random() >= p_fail:
            delay_days = int(rng.integers(0, cfg.due_days_after_invoice + 1))
            success_date = invoice_date + timedelta(days=delay_days)
            return [(success_date, "succeeded", None)], True, deadline

        reason_names = [name for name, _ in FAILURE_REASONS]
        reason_weights = [weight for _, weight in FAILURE_REASONS]
        attempts: list[tuple[date, str, str | None]] = [
            (due_date, "failed", _choose(rng, reason_names, reason_weights))
        ]
        for retry_number, recovery_probability in enumerate(
            cfg.retry_recovery_probabilities, start=1
        ):
            retry_date = due_date + timedelta(days=retry_number * cfg.retry_interval_days)
            if retry_date >= deadline:
                break
            if rng.random() < recovery_probability:
                attempts.append((retry_date, "succeeded", None))
                return attempts, True, deadline
            attempts.append((retry_date, "failed", _choose(rng, reason_names, reason_weights)))
        return attempts, False, deadline

    # ------------------------------------------------------------------
    # Profile dynamics and hazing
    # ------------------------------------------------------------------
    def _next_profile(self, rng: np.random.Generator, current_idx: int) -> int:
        probabilities = self.transitions[current_idx]
        draw = float(rng.random())
        cumulative = 0.0
        for idx, probability in enumerate(probabilities):
            cumulative += float(probability)
            if draw < cumulative:
                return idx
        nonzero = np.flatnonzero(probabilities)
        return int(nonzero[-1]) if len(nonzero) else current_idx

    def _decide_plan_change(
        self,
        rng: np.random.Generator,
        plan_code: PlanCode,
        billing_cycle: BillingCycle,
        profile_idx: int,
        user_count: int,
    ) -> tuple[PlanCode, str]:
        probabilities = (
            self.plan_changes.monthly if billing_cycle == "monthly" else self.plan_changes.annual
        )
        profile_name = PROFILE_ORDER[profile_idx]
        upgrade_probability = probabilities.upgrade
        downgrade_probability = probabilities.downgrade
        if profile_name == "expanding":
            upgrade_probability *= 1.5
        if profile_name in ("declining", "low_adoption", "support_friction"):
            downgrade_probability *= 1.5
        if upgrade_probability + downgrade_probability > 1.0:
            scale = 1.0 / (upgrade_probability + downgrade_probability)
            upgrade_probability *= scale
            downgrade_probability *= scale

        draw = float(rng.random())
        if draw < upgrade_probability:
            direction = 1
        elif draw < upgrade_probability + downgrade_probability:
            direction = -1
        else:
            direction = 0
        if direction == 0:
            return plan_code, "renewal"

        current_index = PLAN_ORDER.index(plan_code)
        target_index = current_index + direction
        if target_index < 0 or target_index >= len(PLAN_ORDER):
            return plan_code, "renewal"
        target_plan = self.catalog.plan_for(PLAN_ORDER[target_index])
        if target_plan.max_users is not None and user_count > target_plan.max_users:
            return plan_code, "renewal"
        return cast(PlanCode, target_plan.plan_code), "upgrade" if direction > 0 else "downgrade"

    def _voluntary_churn_probability(
        self,
        *,
        rng: np.random.Generator,
        state: _EngagementState,
        day: date,
        initial_anchor_log: float,
        tenure_days: int,
        plan_code: PlanCode,
        company_size: CompanySize,
        billing_cycle: BillingCycle,
        failed_attempt_dates: Sequence[date],
    ) -> float:
        cfg = self.churn_cfg
        decline_signal = initial_anchor_log - state.engagement_component
        tickets_30d = sum(1 for ticket_day, _ in state.tickets if 0 < (day - ticket_day).days <= 30)
        high_priority_30d = sum(
            1
            for ticket_day, priority in state.tickets
            if priority in ("high", "urgent") and 0 < (day - ticket_day).days <= 30
        )
        failed_current = sum(1 for attempt_day in failed_attempt_dates if attempt_day < day)
        logit = (
            cfg.voluntary_logit_intercept
            + float(self.churn_offset[state.profile_idx])
            + cfg.beta_engagement_decline * decline_signal
            + cfg.beta_support_tickets_30d * min(tickets_30d, 4)
            + cfg.beta_high_priority_tickets_30d * high_priority_30d
            + cfg.beta_failed_payments_current * min(failed_current, 3)
            + cfg.beta_new_account * (1.0 if tenure_days < cfg.new_account_tenure_days else 0.0)
            + cfg.beta_annual_renewal * (1.0 if billing_cycle == "annual" else 0.0)
            + cfg.plan_logit_adjustments[plan_code]
            + cfg.company_size_logit_adjustments[company_size]
            + float(rng.normal(0.0, cfg.logit_noise_sigma))
        )
        return _sigmoid(logit)

    def _choose_churn_reason(
        self,
        rng: np.random.Generator,
        state: _EngagementState,
        day: date,
        initial_anchor_log: float,
        failed_attempt_dates: Sequence[date],
    ) -> str:
        profile_name = PROFILE_ORDER[state.profile_idx]
        decline_signal = initial_anchor_log - state.engagement_component
        tickets_30d = sum(1 for ticket_day, _ in state.tickets if 0 < (day - ticket_day).days <= 30)
        high_priority_30d = sum(
            1
            for ticket_day, priority in state.tickets
            if priority in ("high", "urgent") and 0 < (day - ticket_day).days <= 30
        )
        failed_current = sum(1 for attempt_day in failed_attempt_dates if attempt_day < day)
        if profile_name == "support_friction" or high_priority_30d >= 1 or tickets_30d >= 2:
            return "support_friction"
        if decline_signal >= 0.35:
            return "engagement_decline"
        if profile_name == "low_adoption":
            return "low_adoption"
        if failed_current >= 1:
            return "price_value"
        if profile_name == "onboarding":
            return "project_ended"
        reason_names = [reason for reason, _ in VOLUNTARY_REASONS]
        reason_weights = [weight for _, weight in VOLUNTARY_REASONS]
        return _choose(rng, reason_names, reason_weights)

    def _simulate_period_days(
        self,
        *,
        rng: np.random.Generator,
        subscription_id: int,
        account_id: int,
        users: list[_UserState],
        state: _EngagementState,
        account_activity_log_factor: float,
        initial_anchor_log: float,
        plan_code: PlanCode,
        company_size: CompanySize,
        billing_cycle: BillingCycle,
        account_start_date: date,
        start_day: date,
        end_day: date,
        request_date: date | None,
        term_end: date,
        failed_attempt_dates: Sequence[date],
    ) -> _ChurnDecision | None:
        behavior = self.behavior
        review_interval = behavior.profile_review_interval_days
        sigma = behavior.daily_log_engagement_sigma
        phi = behavior.daily_log_engagement_autocorrelation
        innovation_sigma = sigma * math.sqrt(max(0.0, 1.0 - phi * phi))
        baseline_rate = self.params.daily_event_rate_per_active_account_mean
        category_names = [name for name, _ in TICKET_CATEGORIES]
        category_weights = [weight for _, weight in TICKET_CATEGORIES]
        base_priority_names = [name for name, _ in PRIORITY_WEIGHTS_BASE]
        base_priority_weights = [weight for _, weight in PRIORITY_WEIGHTS_BASE]
        friction_priority_names = [name for name, _ in PRIORITY_WEIGHTS_FRICTION]
        friction_priority_weights = [weight for _, weight in PRIORITY_WEIGHTS_FRICTION]
        decision: _ChurnDecision | None = None
        total_days = (end_day - start_day).days + 1

        for offset in range(max(0, total_days)):
            day = start_day + timedelta(days=offset)

            if state.days_in_profile >= review_interval:
                state.profile_idx = self._next_profile(rng, state.profile_idx)
                state.days_in_profile = 0

            state.ar_state = phi * state.ar_state + float(rng.normal(0.0, innovation_sigma))
            profile = self.profile_params[state.profile_idx]
            state.engagement_component = (
                math.log(profile.activity_multiplier)
                + profile.log_engagement_trend_per_day * state.days_in_profile
                + state.ar_state
            )

            if request_date is not None and day == request_date and decision is None:
                probability = self._voluntary_churn_probability(
                    rng=rng,
                    state=state,
                    day=day,
                    initial_anchor_log=initial_anchor_log,
                    tenure_days=(day - account_start_date).days,
                    plan_code=plan_code,
                    company_size=company_size,
                    billing_cycle=billing_cycle,
                    failed_attempt_dates=failed_attempt_dates,
                )
                if rng.random() < probability:
                    reason = self._choose_churn_reason(
                        rng, state, day, initial_anchor_log, failed_attempt_dates
                    )
                    self.builder.add_event(
                        subscription_id,
                        "cancellation_requested",
                        _day_start(day),
                        term_end,
                        None,
                        None,
                        {},
                    )
                    days_after_request = (term_end - day).days
                    revoked = False
                    if (
                        days_after_request >= 2
                        and rng.random() < self.churn_cfg.cancellation_revoke_probability
                    ):
                        revoked = True
                        revoke_date = day + timedelta(days=int(rng.integers(1, days_after_request)))
                        if revoke_date <= self.obs_end:
                            self.builder.add_event(
                                subscription_id,
                                "cancellation_revoked",
                                _day_start(revoke_date),
                                None,
                                None,
                                None,
                                {},
                            )
                    decision = _ChurnDecision(requested=True, revoked=revoked, reason=reason)
                else:
                    decision = _ChurnDecision(requested=False, revoked=False, reason=None)

            # Daily product activity
            weekday_multiplier = float(self.weekday_multipliers[day.weekday()])
            month_multiplier = float(self.month_multipliers[day.month - 1])
            log_engagement = (
                account_activity_log_factor
                + state.engagement_component
                + math.log(weekday_multiplier)
                + math.log(month_multiplier)
            )
            intensity = min(
                max(math.exp(log_engagement), behavior.min_activity_multiplier),
                behavior.max_activity_multiplier,
            )
            n_events = int(rng.poisson(baseline_rate * intensity))
            if n_events > 0:
                active_users = [
                    user
                    for user in users
                    if user.created_date <= day
                    and (user.deactivated_date is None or day < user.deactivated_date)
                ]
                weights = np.array([user.weight for user in active_users], dtype=float)
                weights = weights / weights.sum()
                type_counts = rng.multinomial(n_events, self.event_mix[state.profile_idx])
                seconds = rng.integers(0, 86_400, size=n_events)
                user_positions = rng.choice(len(active_users), size=n_events, p=weights)
                cursor = 0
                for type_index, count_value in enumerate(type_counts):
                    count = int(count_value)
                    if count == 0:
                        continue
                    event_type = EVENT_TYPES[type_index]
                    for position in range(cursor, cursor + count):
                        user = active_users[int(user_positions[position])]
                        self.builder.add_activity(
                            account_id,
                            user.user_id,
                            event_type,
                            _timestamp(day, int(seconds[position])),
                        )
                    cursor += count

            # Support tickets
            if rng.random() < float(self.ticket_probability[state.profile_idx]):
                created_at = _timestamp(day, int(rng.integers(0, 86_400)))
                category = _choose(rng, category_names, category_weights)
                if PROFILE_ORDER[state.profile_idx] == "support_friction":
                    priority = _choose(rng, friction_priority_names, friction_priority_weights)
                else:
                    priority = _choose(rng, base_priority_names, base_priority_weights)
                response_low, response_high = FIRST_RESPONSE_MINUTES[priority]
                handle_low, handle_high = HANDLE_MINUTES_AFTER_RESPONSE[priority]
                first_response_candidate = created_at + timedelta(
                    minutes=int(rng.integers(response_low, response_high + 1))
                )
                resolved_candidate = first_response_candidate + timedelta(
                    minutes=int(rng.integers(handle_low, handle_high + 1))
                )
                first_response_at: datetime | None
                resolved_at: datetime | None
                if first_response_candidate.date() > self.obs_end:
                    first_response_at = None
                    resolved_at = None
                elif resolved_candidate.date() > self.obs_end:
                    first_response_at = first_response_candidate
                    resolved_at = None
                else:
                    first_response_at = first_response_candidate
                    resolved_at = resolved_candidate
                self.builder.add_ticket(
                    account_id,
                    category,
                    priority,
                    created_at,
                    first_response_at,
                    resolved_at,
                )
                state.tickets.append((day, priority))

            state.days_in_profile += 1

        return decision


def _config_hash(config: GenerationConfig) -> str:
    canonical = json.dumps(
        config.model_dump(mode="json"),
        sort_keys=True,
        separators=(",", ":"),
        ensure_ascii=False,
    )
    return hashlib.sha256(canonical.encode("utf-8")).hexdigest()


def acquisition_dates(config: GenerationConfig) -> list[date]:
    """Return sorted deterministic acquisition dates for all configured accounts."""
    window_days = (config.observation_end_date - config.observation_start_date).days + 1
    all_days = [
        config.observation_start_date + timedelta(days=offset) for offset in range(window_days)
    ]
    month_multipliers = config.business.acquisition_month_multipliers
    weights = np.array([month_multipliers[d.month - 1] for d in all_days], dtype=float)
    weights = weights / weights.sum()
    date_rng = np.random.default_rng(np.random.SeedSequence([config.seed, 0]))
    chosen_indices = date_rng.choice(
        len(all_days), size=config.account_count, replace=True, p=weights
    )
    return sorted(all_days[int(index)] for index in chosen_indices)


def _new_dataset(config: GenerationConfig) -> GeneratedDataset:
    return GeneratedDataset(
        observation_start_date=config.observation_start_date,
        observation_end_date=config.observation_end_date,
        seed=config.seed,
        config_hash=_config_hash(config),
        generator_version=__version__,
        config_snapshot=config.model_dump(mode="json"),
    )


def generate_dataset(config: GenerationConfig, catalog: CatalogConfig) -> GeneratedDataset:
    """Generate a synthetic longitudinal InsightFlow dataset.

    The same ``config`` (including ``seed``) always produces identical rows and
    the same :meth:`GeneratedDataset.content_hash`.
    """
    for plan_code in config.business.plans:
        catalog.plan_for(plan_code)
    dataset = _new_dataset(config)
    builder = _DatasetBuilder(dataset)
    simulator = _AccountSimulator(builder, config, catalog, Faker("en_US"))
    for account_id, start_date in enumerate(acquisition_dates(config), start=1):
        simulator.simulate(account_id, start_date)
    return dataset


def generate_dataset_chunk(
    config: GenerationConfig,
    catalog: CatalogConfig,
    account_dates: Sequence[tuple[int, date]],
    start_ids: dict[str, int],
) -> tuple[GeneratedDataset, dict[str, int]]:
    """Generate rows for a contiguous range of account IDs.

    IDs continue from ``start_ids`` and the deterministic account RNG stream is
    keyed by the real ``account_id``, so concatenating chunks in account order
    yields exactly the same rows as generating all accounts in one call.
    """
    for plan_code in config.business.plans:
        catalog.plan_for(plan_code)
    if not account_dates:
        return _new_dataset(config), dict(start_ids)
    first_id = account_dates[0][0]
    if first_id != start_ids["account"]:
        raise ValueError(
            f"first account_id {first_id} must equal start_ids['account'] "
            f"({start_ids['account']}) so IDs continue deterministically"
        )
    dataset = _new_dataset(config)
    builder = _DatasetBuilder(dataset, start_ids=start_ids)
    simulator = _AccountSimulator(builder, config, catalog, Faker("en_US"))
    for account_id, start_date in account_dates:
        simulator.simulate(account_id, start_date)
    return dataset, builder.next_ids
