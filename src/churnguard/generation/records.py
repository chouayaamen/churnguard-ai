"""In-memory records produced by the synthetic data generator."""

from __future__ import annotations

import hashlib
import json
from dataclasses import dataclass, field, fields
from datetime import date, datetime
from decimal import Decimal
from typing import Any

PriceRef = tuple[str, str, date]  # (plan_code, billing_cycle, effective_from)

TABLE_ATTRIBUTES: tuple[str, ...] = (
    "accounts",
    "account_users",
    "subscriptions",
    "subscription_periods",
    "subscription_events",
    "activity_events",
    "support_tickets",
    "invoices",
    "payment_attempts",
)


@dataclass(frozen=True, slots=True)
class AccountRow:
    account_id: int
    company_name: str
    industry: str
    company_size: str
    country_code: str
    created_at: datetime
    source_name: str


@dataclass(frozen=True, slots=True)
class AccountUserRow:
    user_id: int
    account_id: int
    role: str
    created_at: datetime
    deactivated_at: datetime | None


@dataclass(frozen=True, slots=True)
class SubscriptionRow:
    subscription_id: int
    account_id: int
    reactivated_from_subscription_id: int | None
    created_at: datetime


@dataclass(frozen=True, slots=True)
class SubscriptionPeriodRow:
    period_id: int
    subscription_id: int
    price_ref: PriceRef
    start_date: date
    end_date: date
    start_reason: str


@dataclass(frozen=True, slots=True)
class SubscriptionEventRow:
    event_id: int
    subscription_id: int
    event_type: str
    occurred_at: datetime
    effective_date: date | None
    old_price_ref: PriceRef | None
    new_price_ref: PriceRef | None
    metadata: dict[str, Any] = field(default_factory=dict)


@dataclass(frozen=True, slots=True)
class ActivityEventRow:
    event_id: int
    account_id: int
    user_id: int | None
    event_type: str
    occurred_at: datetime


@dataclass(frozen=True, slots=True)
class SupportTicketRow:
    ticket_id: int
    account_id: int
    category: str
    priority: str
    created_at: datetime
    first_response_at: datetime | None
    resolved_at: datetime | None


@dataclass(frozen=True, slots=True)
class InvoiceRow:
    invoice_id: int
    period_id: int
    invoice_date: date
    due_date: date
    amount: Decimal
    currency: str


@dataclass(frozen=True, slots=True)
class PaymentAttemptRow:
    payment_attempt_id: int
    invoice_id: int
    attempted_at: datetime
    amount: Decimal
    outcome: str
    failure_reason: str | None


def _json_default(value: Any) -> Any:
    if isinstance(value, datetime | date):
        return value.isoformat()
    if isinstance(value, Decimal):
        return format(value, "f")
    if isinstance(value, tuple):
        return list(value)
    raise TypeError(f"Cannot serialize {type(value).__name__} for content hashing")


def encode_row(row: Any) -> bytes:
    """Encode one row deterministically for content hashing."""
    values = [getattr(row, item.name) for item in fields(row)]
    encoded = json.dumps(
        values,
        default=_json_default,
        separators=(",", ":"),
        ensure_ascii=False,
        sort_keys=True,
    )
    return encoded.encode("utf-8") + b"\n"


class StreamingDatasetHasher:
    """Chunk-size-independent content hash over tables concatenated in table order.

    Rows must be fed in table order and in account-id order, which is how chunks
    are generated. The final digest is computed only from per-table digests, so
    splitting the same account generation into different chunk sizes yields the
    same result.
    """

    def __init__(self) -> None:
        self._table_hashers = {name: hashlib.sha256() for name in TABLE_ATTRIBUTES}

    def update(self, dataset: GeneratedDataset) -> None:
        """Feed one chunk dataset whose rows continue in deterministic order."""
        for name in TABLE_ATTRIBUTES:
            hasher = self._table_hashers[name]
            for row in getattr(dataset, name):
                hasher.update(encode_row(row))

    def hexdigest(self) -> str:
        """Return the combined SHA-256 hex digest."""
        combined = hashlib.sha256()
        for name in TABLE_ATTRIBUTES:
            combined.update(name.encode("utf-8"))
            combined.update(b"\n")
            combined.update(self._table_hashers[name].hexdigest().encode("ascii"))
            combined.update(b"\n")
        return combined.hexdigest()


@dataclass(slots=True)
class GeneratedDataset:
    """All generated rows plus reproducibility metadata."""

    observation_start_date: date
    observation_end_date: date
    seed: int
    config_hash: str
    generator_version: str
    config_snapshot: dict[str, Any]
    accounts: list[AccountRow] = field(default_factory=list)
    account_users: list[AccountUserRow] = field(default_factory=list)
    subscriptions: list[SubscriptionRow] = field(default_factory=list)
    subscription_periods: list[SubscriptionPeriodRow] = field(default_factory=list)
    subscription_events: list[SubscriptionEventRow] = field(default_factory=list)
    activity_events: list[ActivityEventRow] = field(default_factory=list)
    support_tickets: list[SupportTicketRow] = field(default_factory=list)
    invoices: list[InvoiceRow] = field(default_factory=list)
    payment_attempts: list[PaymentAttemptRow] = field(default_factory=list)

    def row_counts(self) -> dict[str, int]:
        """Return row counts keyed by table/collection name."""
        return {name: len(getattr(self, name)) for name in TABLE_ATTRIBUTES}

    def content_hash(self) -> str:
        """Compute a deterministic SHA-256 hash over all generated rows.

        Excludes wall-clock metadata (run timestamps, database IDs), so the same
        seed and configuration always produce the same hash.
        """
        digest = hashlib.sha256()
        for name in TABLE_ATTRIBUTES:
            digest.update(name.encode("utf-8"))
            for row in getattr(self, name):
                digest.update(encode_row(row))
        return digest.hexdigest()
