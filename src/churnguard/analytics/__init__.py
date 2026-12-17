"""Analytics layer builders: daily usage, churn episodes, snapshots, labels."""

from __future__ import annotations

from churnguard.analytics.snapshots import (
    AnalyticsError,
    AnalyticsSummary,
    build_analytics,
    month_end_dates,
)

__all__ = ["AnalyticsError", "AnalyticsSummary", "build_analytics", "month_end_dates"]
