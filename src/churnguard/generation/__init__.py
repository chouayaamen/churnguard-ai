"""Synthetic data generation package."""

from __future__ import annotations

from churnguard.generation.generator import add_months, generate_dataset
from churnguard.generation.records import GeneratedDataset

__all__ = ["GeneratedDataset", "add_months", "generate_dataset"]
