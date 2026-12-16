"""Data validation package."""

from __future__ import annotations

from churnguard.validation.dataset import DatasetValidationError, validate_dataset

__all__ = ["DatasetValidationError", "validate_dataset"]
