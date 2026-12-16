"""Integration tests for Schema v1 constraints, exclusion rules, and indexes."""

from __future__ import annotations

from datetime import UTC, date, datetime
from decimal import Decimal
from functools import partial
from typing import Any

import pytest
from sqlalchemy import text
from sqlalchemy.engine import Connection

from tests.integration.helpers import (
    DAY_START,
    build_minimal_graph,
    expect_integrity_error,
    expect_integrity_failure,
    insert_account,
    insert_dataset_version,
    insert_generation_run,
    insert_label,
    insert_period,
    insert_plan,
    insert_price,
    insert_snapshot,
    insert_source,
    insert_subscription,
    insert_user,
    scalar,
)

pytestmark = pytest.mark.integration


@pytest.fixture
def graph(db_connection: Connection) -> dict[str, int]:
    """One valid row per core entity inside the test transaction."""
    return build_minimal_graph(db_connection)


# ---------------------------------------------------------------------------
# meta
# ---------------------------------------------------------------------------


class TestMetaTables:
    def test_data_sources_accepts_valid_types_and_rejects_bad_values(
        self, db_connection: Connection
    ) -> None:
        for index, source_type in enumerate(("synthetic", "public_reference", "manual_config")):
            insert_source(db_connection, name=f"source_{index}", source_type=source_type)

        expect_integrity_error(
            db_connection,
            "INSERT INTO meta.data_sources (source_name, source_type, description) "
            "VALUES ('bad_type', 'scraped', 'x')",
        )
        expect_integrity_error(
            db_connection,
            "INSERT INTO meta.data_sources (source_name, source_type, description) "
            "VALUES ('source_0', 'synthetic', 'duplicate name')",
        )

    def test_generation_run_requires_known_source_and_valid_status(
        self, db_connection: Connection
    ) -> None:
        source_id = insert_source(db_connection)
        insert_generation_run(db_connection, source_id)

        expect_integrity_error(
            db_connection,
            """
            INSERT INTO meta.generation_runs (
                source_id, seed, config_hash, generator_version, status, started_at,
                config_snapshot
            )
            VALUES (999999, 1, repeat('b', 64), 'test', 'succeeded', :started_at,
                    CAST('{}' AS jsonb))
            """,
            {"started_at": DAY_START},
        )
        expect_integrity_error(
            db_connection,
            """
            INSERT INTO meta.generation_runs (
                source_id, seed, config_hash, generator_version, status, started_at,
                config_snapshot
            )
            VALUES (:source_id, 1, repeat('b', 64), 'test', 'paused', :started_at,
                    CAST('{}' AS jsonb))
            """,
            {"source_id": source_id, "started_at": DAY_START},
        )

    def test_dataset_version_window_must_be_ordered(self, db_connection: Connection) -> None:
        source_id = insert_source(db_connection)
        run_id = insert_generation_run(db_connection, source_id)

        expect_integrity_error(
            db_connection,
            """
            INSERT INTO meta.dataset_versions (
                version_label, generation_run_id, observation_start_date,
                observation_end_date, schema_revision, label_definition_version
            )
            VALUES ('bad-window', :run_id, DATE '2024-01-01', DATE '2023-01-01', 'r1', 'v1')
            """,
            {"run_id": run_id},
        )


# ---------------------------------------------------------------------------
# catalog: plans and effective-dated prices
# ---------------------------------------------------------------------------


class TestPlanPrices:
    def test_overlapping_effective_range_is_rejected(
        self, db_connection: Connection, graph: dict[str, int]
    ) -> None:
        # The base plan already has an open-ended monthly price starting 2020-01-01.
        expect_integrity_error(
            db_connection,
            """
            INSERT INTO core.plan_prices (
                plan_id, billing_cycle, billing_period_months, price_amount, currency,
                effective_from, effective_to
            )
            VALUES (:plan_id, 'monthly', 1, 59.00, 'USD', DATE '2021-01-01', NULL)
            """,
            {"plan_id": graph["plan_id"]},
        )

    def test_adjacent_price_ranges_are_allowed(self, db_connection: Connection) -> None:
        plan_id = insert_plan(db_connection, plan_code="history_plan")
        insert_price(
            db_connection,
            plan_id,
            effective_from=date(2020, 1, 1),
            effective_to=date(2021, 1, 1),
            amount=Decimal("39.00"),
        )
        insert_price(
            db_connection,
            plan_id,
            effective_from=date(2021, 1, 1),
            effective_to=date(2022, 1, 1),
            amount=Decimal("45.00"),
        )
        insert_price(
            db_connection,
            plan_id,
            effective_from=date(2022, 1, 1),
            effective_to=None,
            amount=Decimal("49.00"),
        )

        count = scalar(
            db_connection,
            "SELECT count(*) FROM core.plan_prices WHERE plan_id = :plan_id",
            {"plan_id": plan_id},
        )
        assert count == 3

    @pytest.mark.parametrize(
        ("billing_cycle", "months"),
        [("monthly", 12), ("annual", 1)],
    )
    def test_billing_period_months_must_match_cycle(
        self, db_connection: Connection, graph: dict[str, int], billing_cycle: str, months: int
    ) -> None:
        expect_integrity_error(
            db_connection,
            """
            INSERT INTO core.plan_prices (
                plan_id, billing_cycle, billing_period_months, price_amount, currency,
                effective_from, effective_to
            )
            VALUES (:plan_id, :billing_cycle, :months, 99.00, 'USD', DATE '2022-01-01', NULL)
            """,
            {"plan_id": graph["plan_id"], "billing_cycle": billing_cycle, "months": months},
        )

    @pytest.mark.parametrize(
        ("column_overrides", "effective_from", "effective_to"),
        [
            ({"price_amount": "0.00"}, date(2022, 1, 1), None),
            ({"price_amount": "-5.00"}, date(2022, 1, 1), None),
            ({"currency": "EUR"}, date(2022, 1, 1), None),
            ({"price_amount": "99.00"}, date(2022, 1, 1), date(2022, 1, 1)),
            ({"price_amount": "99.00"}, date(2022, 1, 1), date(2021, 1, 1)),
        ],
    )
    def test_price_value_and_range_checks(
        self,
        db_connection: Connection,
        graph: dict[str, int],
        column_overrides: dict[str, str],
        effective_from: date,
        effective_to: date | None,
    ) -> None:
        params: dict[str, Any] = {
            "plan_id": graph["plan_id"],
            "price_amount": column_overrides.get("price_amount", "99.00"),
            "currency": column_overrides.get("currency", "USD"),
            "effective_from": effective_from,
            "effective_to": effective_to,
        }
        expect_integrity_error(
            db_connection,
            """
            INSERT INTO core.plan_prices (
                plan_id, billing_cycle, billing_period_months, price_amount, currency,
                effective_from, effective_to
            )
            VALUES (:plan_id, 'annual', 12, :price_amount, :currency, :effective_from,
                    :effective_to)
            """,
            params,
        )

    def test_plan_limits_and_duplicate_codes(self, db_connection: Connection) -> None:
        insert_plan(db_connection, plan_code="unique_plan")
        expect_integrity_error(
            db_connection,
            "INSERT INTO core.plans (plan_code, plan_name) VALUES ('unique_plan', 'Dup')",
        )
        expect_integrity_error(
            db_connection,
            "INSERT INTO core.plans (plan_code, plan_name, max_users) "
            "VALUES ('bad_limit', 'Bad', 0)",
        )


# ---------------------------------------------------------------------------
# subscriptions, periods, lifecycle events
# ---------------------------------------------------------------------------


class TestSubscriptionsAndPeriods:
    def test_overlapping_periods_are_rejected_and_adjacent_allowed(
        self, db_connection: Connection, graph: dict[str, int]
    ) -> None:
        subscription_id = graph["subscription_id"]
        price_id = graph["plan_price_id"]
        # Existing period: [2023-01-01, 2023-02-01)
        expect_integrity_error(
            db_connection,
            """
            INSERT INTO core.subscription_periods (
                subscription_id, plan_price_id, start_date, end_date, start_reason
            )
            VALUES (:subscription_id, :price_id, DATE '2023-01-15', DATE '2023-02-15', 'renewal')
            """,
            {"subscription_id": subscription_id, "price_id": price_id},
        )

        period_id = insert_period(
            db_connection,
            subscription_id,
            price_id,
            start_date=date(2023, 2, 1),
            end_date=date(2023, 3, 1),
            start_reason="renewal",
        )
        assert period_id > 0

        # Overlap with the newly inserted second period is also rejected.
        expect_integrity_error(
            db_connection,
            """
            INSERT INTO core.subscription_periods (
                subscription_id, plan_price_id, start_date, end_date, start_reason
            )
            VALUES (:subscription_id, :price_id, DATE '2023-02-15', DATE '2023-03-15', 'renewal')
            """,
            {"subscription_id": subscription_id, "price_id": price_id},
        )

    def test_periods_of_different_subscriptions_may_share_dates(
        self, db_connection: Connection, graph: dict[str, int]
    ) -> None:
        other_account = insert_account(
            db_connection, graph["source_id"], company_name="Second Synthetic Ltd"
        )
        other_subscription = insert_subscription(db_connection, other_account)
        period_id = insert_period(db_connection, other_subscription, graph["plan_price_id"])
        assert period_id > 0

    def test_invalid_period_dates_and_start_reason(
        self, db_connection: Connection, graph: dict[str, int]
    ) -> None:
        params = {
            "subscription_id": graph["subscription_id"],
            "price_id": graph["plan_price_id"],
        }
        base_sql = """
            INSERT INTO core.subscription_periods (
                subscription_id, plan_price_id, start_date, end_date, start_reason
            )
            VALUES (:subscription_id, :price_id, :start_date, :end_date, :start_reason)
        """
        expect_integrity_error(
            db_connection,
            base_sql,
            {
                **params,
                "start_date": date(2023, 3, 1),
                "end_date": date(2023, 3, 1),
                "start_reason": "renewal",
            },
        )
        expect_integrity_error(
            db_connection,
            base_sql,
            {
                **params,
                "start_date": date(2023, 4, 1),
                "end_date": date(2023, 3, 1),
                "start_reason": "renewal",
            },
        )
        expect_integrity_error(
            db_connection,
            base_sql,
            {
                **params,
                "start_date": date(2023, 2, 1),
                "end_date": date(2023, 3, 1),
                "start_reason": "trial",
            },
        )

    def test_reactivation_must_reference_one_prior_subscription_once(
        self, db_connection: Connection, graph: dict[str, int]
    ) -> None:
        reactivated_id = insert_subscription(
            db_connection, graph["account_id"], reactivated_from=graph["subscription_id"]
        )
        assert reactivated_id > 0

        expect_integrity_error(
            db_connection,
            """
            INSERT INTO core.subscriptions (account_id, reactivated_from_subscription_id)
            VALUES (:account_id, :parent_id)
            """,
            {"account_id": graph["account_id"], "parent_id": graph["subscription_id"]},
        )

        expect_integrity_error(
            db_connection,
            """
            INSERT INTO core.subscriptions (
                subscription_id, account_id, reactivated_from_subscription_id
            )
            VALUES (990001, :account_id, 990001)
            """,
            {"account_id": graph["account_id"]},
        )

    def test_subscription_event_types_and_price_references(
        self, db_connection: Connection, graph: dict[str, int]
    ) -> None:
        scalar(
            db_connection,
            """
            INSERT INTO core.subscription_events (
                subscription_id, event_type, occurred_at, effective_date, metadata
            )
            VALUES (
                :subscription_id, 'churned', :occurred_at, DATE '2023-02-01',
                CAST('{"churn_type": "voluntary", "primary_reason": "low_adoption"}' AS jsonb)
            )
            RETURNING event_id
            """,
            {"subscription_id": graph["subscription_id"], "occurred_at": DAY_START},
        )
        expect_integrity_error(
            db_connection,
            """
            INSERT INTO core.subscription_events (subscription_id, event_type, occurred_at)
            VALUES (:subscription_id, 'paused', :occurred_at)
            """,
            {"subscription_id": graph["subscription_id"], "occurred_at": DAY_START},
        )
        expect_integrity_error(
            db_connection,
            """
            INSERT INTO core.subscription_events (
                subscription_id, event_type, occurred_at, new_plan_price_id
            )
            VALUES (:subscription_id, 'upgraded', :occurred_at, 999999)
            """,
            {"subscription_id": graph["subscription_id"], "occurred_at": DAY_START},
        )

    def test_account_usage_daily_primary_key_checks(
        self, db_connection: Connection, graph: dict[str, int]
    ) -> None:
        sql = """
            INSERT INTO analytics.account_usage_daily (
                account_id, usage_date, login_count, active_users
            )
            VALUES (:account_id, :usage_date, :login_count, :active_users)
            RETURNING account_id
        """
        scalar(
            db_connection,
            sql,
            {
                "account_id": graph["account_id"],
                "usage_date": date(2023, 1, 10),
                "login_count": 5,
                "active_users": 2,
            },
        )
        expect_integrity_error(
            db_connection,
            sql,
            {
                "account_id": graph["account_id"],
                "usage_date": date(2023, 1, 10),
                "login_count": 1,
                "active_users": 1,
            },
        )
        expect_integrity_error(
            db_connection,
            sql,
            {
                "account_id": graph["account_id"],
                "usage_date": date(2023, 1, 11),
                "login_count": -1,
                "active_users": 1,
            },
        )
        expect_integrity_error(
            db_connection,
            sql,
            {
                "account_id": graph["account_id"],
                "usage_date": date(2023, 1, 12),
                "login_count": 1,
                "active_users": -2,
            },
        )


# ---------------------------------------------------------------------------
# accounts, users, activity, support
# ---------------------------------------------------------------------------


class TestAccountsUsersActivitySupport:
    def test_account_constraints(self, db_connection: Connection, graph: dict[str, int]) -> None:
        expect_integrity_error(
            db_connection,
            """
            INSERT INTO core.accounts (
                company_name, industry, company_size, country_code, created_at, source_id
            )
            VALUES ('Bad Size Inc', 'technology', 'gigantic', 'US', :created_at, :source_id)
            """,
            {"created_at": DAY_START, "source_id": graph["source_id"]},
        )
        expect_integrity_error(
            db_connection,
            """
            INSERT INTO core.accounts (
                company_name, industry, company_size, country_code, created_at, source_id
            )
            VALUES ('No Source Inc', 'technology', 'startup', 'US', :created_at, 999999)
            """,
            {"created_at": DAY_START},
        )

    def test_account_user_role_and_deactivation_checks(
        self, db_connection: Connection, graph: dict[str, int]
    ) -> None:
        expect_integrity_error(
            db_connection,
            """
            INSERT INTO core.account_users (account_id, role, created_at)
            VALUES (:account_id, 'owner', :created_at)
            """,
            {"account_id": graph["account_id"], "created_at": DAY_START},
        )
        expect_integrity_error(
            db_connection,
            """
            INSERT INTO core.account_users (account_id, role, created_at, deactivated_at)
            VALUES (:account_id, 'viewer', :created_at, :deactivated_at)
            """,
            {
                "account_id": graph["account_id"],
                "created_at": DAY_START,
                "deactivated_at": DAY_START,
            },
        )
        deactivated_id = insert_user(
            db_connection,
            graph["account_id"],
            role="viewer",
            deactivated_at=datetime(2023, 2, 1, tzinfo=UTC),
        )
        assert deactivated_id > 0

    def test_activity_event_requires_matching_account_and_user(
        self, db_connection: Connection, graph: dict[str, int]
    ) -> None:
        sql = """
            INSERT INTO core.activity_events (
                account_id, user_id, event_type, occurred_at
            )
            VALUES (:account_id, :user_id, :event_type, :occurred_at)
            RETURNING event_id
        """
        # Account-level event without a user is valid.
        assert scalar(
            db_connection,
            sql,
            {
                "account_id": graph["account_id"],
                "user_id": None,
                "event_type": "login",
                "occurred_at": DAY_START,
            },
        )
        # Matching account + user is valid.
        assert scalar(
            db_connection,
            sql,
            {
                "account_id": graph["account_id"],
                "user_id": graph["user_id"],
                "event_type": "dashboard_viewed",
                "occurred_at": DAY_START,
            },
        )
        # Unknown event type is rejected.
        expect_integrity_error(
            db_connection,
            sql,
            {
                "account_id": graph["account_id"],
                "user_id": None,
                "event_type": "teleported",
                "occurred_at": DAY_START,
            },
        )
        # User belonging to another account is rejected by the composite FK.
        other_account = insert_account(
            db_connection, graph["source_id"], company_name="Other Synthetic Ltd"
        )
        expect_integrity_error(
            db_connection,
            sql,
            {
                "account_id": other_account,
                "user_id": graph["user_id"],
                "event_type": "login",
                "occurred_at": DAY_START,
            },
        )
        # Unknown user_id is rejected.
        expect_integrity_error(
            db_connection,
            sql,
            {
                "account_id": graph["account_id"],
                "user_id": 999999,
                "event_type": "login",
                "occurred_at": DAY_START,
            },
        )

    def test_support_ticket_timestamp_and_category_checks(
        self, db_connection: Connection, graph: dict[str, int]
    ) -> None:
        sql = """
            INSERT INTO core.support_tickets (
                account_id, category, priority, created_at, first_response_at, resolved_at
            )
            VALUES (:account_id, :category, :priority, :created_at, :first_response_at,
                    :resolved_at)
            RETURNING ticket_id
        """
        base: dict[str, Any] = {
            "account_id": graph["account_id"],
            "category": "technical_issue",
            "priority": "high",
            "created_at": DAY_START,
            "first_response_at": datetime(2023, 1, 1, 2, tzinfo=UTC),
            "resolved_at": datetime(2023, 1, 2, tzinfo=UTC),
        }
        assert scalar(db_connection, sql, base) > 0

        expect_integrity_error(
            db_connection,
            sql,
            {**base, "first_response_at": datetime(2022, 12, 31, tzinfo=UTC)},
        )
        expect_integrity_error(
            db_connection, sql, {**base, "resolved_at": datetime(2022, 12, 31, tzinfo=UTC)}
        )
        expect_integrity_error(db_connection, sql, {**base, "category": "complaint"})
        expect_integrity_error(db_connection, sql, {**base, "priority": "critical"})


# ---------------------------------------------------------------------------
# invoices and payments
# ---------------------------------------------------------------------------


class TestBillingTables:
    def test_invoice_rules(self, db_connection: Connection, graph: dict[str, int]) -> None:
        # One invoice per period is enforced by UNIQUE(period_id).
        expect_integrity_error(
            db_connection,
            """
            INSERT INTO core.invoices (period_id, invoice_date, due_date, amount, currency)
            VALUES (:period_id, DATE '2023-01-01', DATE '2023-01-08', 49.00, 'USD')
            """,
            {"period_id": graph["period_id"]},
        )
        # Create another period for negative invoice tests.
        second_period = insert_period(
            db_connection,
            graph["subscription_id"],
            graph["plan_price_id"],
            start_date=date(2023, 2, 1),
            end_date=date(2023, 3, 1),
            start_reason="renewal",
        )
        base_sql = """
            INSERT INTO core.invoices (period_id, invoice_date, due_date, amount, currency)
            VALUES (:period_id, :invoice_date, :due_date, :amount, :currency)
        """
        base = {
            "period_id": second_period,
            "invoice_date": date(2023, 2, 1),
            "due_date": date(2023, 2, 8),
            "amount": "49.00",
            "currency": "USD",
        }
        expect_integrity_error(db_connection, base_sql, {**base, "due_date": date(2023, 1, 31)})
        expect_integrity_error(db_connection, base_sql, {**base, "amount": "0.00"})
        expect_integrity_error(db_connection, base_sql, {**base, "currency": "EUR"})

    def test_payment_attempt_outcome_rules_and_single_success(
        self, db_connection: Connection, graph: dict[str, int]
    ) -> None:
        sql = """
            INSERT INTO core.payment_attempts (
                invoice_id, attempted_at, amount, outcome, failure_reason
            )
            VALUES (:invoice_id, :attempted_at, 49.00, :outcome, :failure_reason)
            RETURNING payment_attempt_id
        """
        invoice_id = graph["invoice_id"]
        # Failed attempt must carry a reason; successful attempt must not.
        expect_integrity_error(
            db_connection,
            sql,
            {
                "invoice_id": invoice_id,
                "attempted_at": DAY_START,
                "outcome": "failed",
                "failure_reason": None,
            },
        )
        expect_integrity_error(
            db_connection,
            sql,
            {
                "invoice_id": invoice_id,
                "attempted_at": DAY_START,
                "outcome": "succeeded",
                "failure_reason": "card_declined",
            },
        )
        expect_integrity_error(
            db_connection,
            sql,
            {
                "invoice_id": invoice_id,
                "attempted_at": DAY_START,
                "outcome": "pending",
                "failure_reason": None,
            },
        )
        # Multiple failed attempts are allowed before a single success.
        for reason in ("insufficient_funds", "card_declined"):
            assert (
                scalar(
                    db_connection,
                    sql,
                    {
                        "invoice_id": invoice_id,
                        "attempted_at": DAY_START,
                        "outcome": "failed",
                        "failure_reason": reason,
                    },
                )
                > 0
            )
        assert (
            scalar(
                db_connection,
                sql,
                {
                    "invoice_id": invoice_id,
                    "attempted_at": datetime(2023, 1, 2, tzinfo=UTC),
                    "outcome": "succeeded",
                    "failure_reason": None,
                },
            )
            > 0
        )
        # A second success for the same invoice violates the partial unique index.
        expect_integrity_error(
            db_connection,
            sql,
            {
                "invoice_id": invoice_id,
                "attempted_at": datetime(2023, 1, 3, tzinfo=UTC),
                "outcome": "succeeded",
                "failure_reason": None,
            },
        )


# ---------------------------------------------------------------------------
# snapshots, episodes, labels
# ---------------------------------------------------------------------------


class TestAnalyticsTables:
    def test_churn_episode_requires_one_row_per_subscription(
        self, db_connection: Connection, graph: dict[str, int]
    ) -> None:
        sql = """
            INSERT INTO analytics.churn_episodes (
                subscription_id, account_id, cancellation_requested_at, effective_churn_date,
                effective_churn_at, churn_type, primary_reason
            )
            VALUES (
                :subscription_id, :account_id, :requested_at, DATE '2023-02-01',
                TIMESTAMPTZ '2023-02-01 00:00:00+00', :churn_type, 'low_adoption'
            )
        """
        params: dict[str, Any] = {
            "subscription_id": graph["subscription_id"],
            "account_id": graph["account_id"],
            "requested_at": datetime(2023, 1, 20, tzinfo=UTC),
            "churn_type": "voluntary",
        }
        db_connection.execute(text(sql), params)

        expect_integrity_error(db_connection, sql, params)

        other_subscription = insert_subscription(db_connection, graph["account_id"])
        expect_integrity_error(
            db_connection,
            sql,
            {**params, "subscription_id": other_subscription, "churn_type": "accidental"},
        )

    def test_snapshot_uniqueness_and_value_checks(
        self, db_connection: Connection, graph: dict[str, int]
    ) -> None:
        dataset_version_id = insert_dataset_version(db_connection)
        base: dict[str, Any] = {
            "dataset_version_id": dataset_version_id,
            "account_id": graph["account_id"],
            "subscription_id": graph["subscription_id"],
            "plan_id": graph["plan_id"],
        }
        snapshot_id = insert_snapshot(db_connection, **base)
        assert snapshot_id > 0

        # Duplicate (dataset_version, account, snapshot_date) is rejected.
        expect_integrity_failure(db_connection, lambda: insert_snapshot(db_connection, **base))
        # Another snapshot date for the same account/version is allowed.
        assert insert_snapshot(db_connection, **base, snapshot_date=date(2023, 2, 28)) > 0

        # Negative metric values are rejected.
        invalid_snapshots: list[dict[str, Any]] = [
            {
                **base,
                "snapshot_date": date(2023, 3, 31),
                "snapshot": {"mrr": Decimal("-0.01")},
            },
            {
                **base,
                "snapshot_date": date(2023, 4, 30),
                "snapshot": {"tenure_days": -1},
            },
            {
                **base,
                "snapshot_date": date(2023, 5, 31),
                "snapshot": {"days_to_renewal": -1},
            },
            {
                **base,
                "snapshot_date": date(2023, 6, 30),
                "snapshot": {"logins_30d": -1},
            },
        ]
        for case in invalid_snapshots:
            snapshot_overrides = case.pop("snapshot")
            action = partial(insert_snapshot, db_connection, **{**case, **snapshot_overrides})
            expect_integrity_failure(db_connection, action)

    def test_label_status_consistency_and_uniqueness(
        self, db_connection: Connection, graph: dict[str, int]
    ) -> None:
        dataset_version_id = insert_dataset_version(db_connection)
        base: dict[str, Any] = {
            "dataset_version_id": dataset_version_id,
            "account_id": graph["account_id"],
            "subscription_id": graph["subscription_id"],
            "plan_id": graph["plan_id"],
        }
        snapshots = [
            insert_snapshot(db_connection, **base, snapshot_date=date(2023, month, 28))
            for month in (1, 2, 3, 4)
        ]

        # Positive, negative, and censored labels with consistent fields succeed.
        assert insert_label(db_connection, snapshots[0]) > 0
        assert (
            insert_label(
                db_connection,
                snapshots[1],
                label_status="negative",
                churn_within_horizon=False,
                target_churn_date=None,
            )
            > 0
        )
        assert (
            insert_label(
                db_connection,
                snapshots[2],
                label_status="censored",
                churn_within_horizon=None,
                target_churn_date=None,
            )
            > 0
        )

        # One label per snapshot and horizon.
        expect_integrity_failure(db_connection, lambda: insert_label(db_connection, snapshots[0]))

        invalid_labels: list[tuple[str, bool | None, date | None, int]] = [
            ("positive", None, date(2023, 5, 1), 60),  # positive needs TRUE
            ("positive", True, None, 60),  # positive needs a target date
            ("negative", True, None, 60),  # negative needs FALSE
            ("negative", None, None, 60),  # negative cannot be NULL
            ("negative", False, date(2023, 5, 1), 60),  # negative has no target date
            ("censored", False, None, 60),  # censored must be NULL
            ("censored", None, None, 30),  # horizon must be 60
            ("excluded", False, None, 60),  # status must be known
        ]
        for status, churn_flag, target_date, horizon in invalid_labels:
            label_action = partial(
                insert_label,
                db_connection,
                snapshots[3],
                label_status=status,
                churn_within_horizon=churn_flag,
                target_churn_date=target_date,
                horizon_days=horizon,
            )
            expect_integrity_failure(db_connection, label_action)
