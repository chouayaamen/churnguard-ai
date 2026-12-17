"""Load saved model artifacts and score feature frames."""

from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path
from typing import Any

import joblib
import numpy as np
import pandas as pd

from churnguard.modeling.evaluation import assign_risk_band


class ArtifactError(ValueError):
    """Raised when a model artifact is missing or invalid."""


@dataclass(slots=True)
class ModelBundle:
    """Loaded pipeline plus its metadata."""

    pipeline: Any
    metadata: dict[str, Any]
    path: str

    @property
    def feature_names(self) -> list[str]:
        return list(self.metadata["features"]["model_features"])

    @property
    def decision_threshold(self) -> float:
        return float(self.metadata["decision_threshold"])


def load_model_bundle(path: str | Path = Path("models/model.joblib")) -> ModelBundle:
    """Load the joblib model bundle written by ``churnguard-train``."""
    artifact_path = Path(path)
    if not artifact_path.exists():
        raise ArtifactError(
            f"Model artifact not found at {artifact_path}. Run churnguard-train first."
        )
    try:
        payload = joblib.load(artifact_path)
    except Exception as exc:  # joblib/pickle errors are varied
        raise ArtifactError(f"Cannot load model artifact '{artifact_path}': {exc}") from exc
    if not isinstance(payload, dict) or "pipeline" not in payload or "metadata" not in payload:
        raise ArtifactError(f"Model artifact '{artifact_path}' has an unexpected structure")
    return ModelBundle(
        pipeline=payload["pipeline"], metadata=payload["metadata"], path=str(artifact_path)
    )


def score_frame(bundle: ModelBundle, frame: pd.DataFrame) -> np.ndarray:
    """Return churn probabilities for rows of a feature frame."""
    missing = [column for column in bundle.feature_names if column not in frame.columns]
    if missing:
        raise ArtifactError(f"Feature frame is missing columns: {missing}")
    features = frame[bundle.feature_names]
    probabilities = bundle.pipeline.predict_proba(features)
    classes = list(bundle.pipeline.classes_)
    if 1 not in classes:
        return np.zeros(len(features), dtype=float)
    return np.asarray(probabilities[:, classes.index(1)], dtype=float)


def add_risk_columns(bundle: ModelBundle, frame: pd.DataFrame) -> pd.DataFrame:
    """Return a copy of ``frame`` with probability, risk band, and threshold flag."""
    scored = frame.copy()
    probabilities = score_frame(bundle, scored)
    policy = bundle.metadata["threshold_policy"]
    scored["churn_probability"] = np.round(probabilities, 6)
    scored["risk_band"] = assign_risk_band(probabilities, policy)
    scored["above_decision_threshold"] = (probabilities >= bundle.decision_threshold).astype(bool)
    return scored
