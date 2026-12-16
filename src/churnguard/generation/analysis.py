"""Derived lifecycle helpers shared by validation and reporting."""

from __future__ import annotations

from dataclasses import dataclass
from datetime import date

from churnguard.generation.records import GeneratedDataset


@dataclass(frozen=True, slots=True)
class ChurnEpisode:
    """A subscription whose final billing period ended inside the observation window."""

    subscription_id: int
    account_id: int
    effective_churn_date: date
    churn_type: str
    primary_reason: str


def derive_churn_episodes(dataset: GeneratedDataset) -> list[ChurnEpisode]:
    """Derive churn episodes from final subscription periods and ``churned`` events."""
    subscription_account = {
        subscription.subscription_id: subscription.account_id
        for subscription in dataset.subscriptions
    }
    last_period_end: dict[int, date] = {}
    for period in dataset.subscription_periods:
        previous = last_period_end.get(period.subscription_id)
        if previous is None or period.end_date > previous:
            last_period_end[period.subscription_id] = period.end_date

    churn_metadata: dict[int, tuple[date, dict[str, object]]] = {}
    for event in dataset.subscription_events:
        if event.event_type == "churned" and event.subscription_id not in churn_metadata:
            effective = event.effective_date or event.occurred_at.date()
            churn_metadata[event.subscription_id] = (effective, event.metadata)

    episodes: list[ChurnEpisode] = []
    for subscription_id in sorted(last_period_end):
        end_date = last_period_end[subscription_id]
        if end_date <= dataset.observation_end_date:
            _, metadata = churn_metadata.get(subscription_id, (end_date, {}))
            episodes.append(
                ChurnEpisode(
                    subscription_id=subscription_id,
                    account_id=subscription_account[subscription_id],
                    effective_churn_date=end_date,
                    churn_type=str(metadata.get("churn_type", "")),
                    primary_reason=str(metadata.get("primary_reason", "")),
                )
            )
    return episodes
