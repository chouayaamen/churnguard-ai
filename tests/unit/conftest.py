"""Fixtures for generator, validation, and metrics tests."""

from __future__ import annotations

from collections.abc import Iterator
from pathlib import Path
from typing import Any

import pytest

from churnguard.config import GenerationConfig, load_generation_config
from churnguard.db.catalog import CatalogConfig, load_catalog_config
from churnguard.generation.generator import generate_dataset
from churnguard.generation.metrics import build_report
from churnguard.generation.records import GeneratedDataset


@pytest.fixture(scope="session")
def catalog(project_root: Path) -> CatalogConfig:
    return load_catalog_config(project_root / "config" / "catalog.yaml")


@pytest.fixture(scope="session")
def prototype_config(project_root: Path) -> GenerationConfig:
    return load_generation_config(project_root / "config" / "generation.prototype.yaml")


@pytest.fixture(scope="session")
def prototype_dataset(
    prototype_config: GenerationConfig, catalog: CatalogConfig
) -> Iterator[GeneratedDataset]:
    yield generate_dataset(prototype_config, catalog)


@pytest.fixture(scope="session")
def prototype_report(
    prototype_dataset: GeneratedDataset, prototype_config: GenerationConfig
) -> dict[str, Any]:
    return build_report(prototype_dataset, prototype_config)
