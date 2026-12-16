"""Database ingestion package."""

from __future__ import annotations

from churnguard.ingestion.loader import LoaderError, LoadSummary, load_generated_dataset

__all__ = ["LoaderError", "LoadSummary", "load_generated_dataset"]
