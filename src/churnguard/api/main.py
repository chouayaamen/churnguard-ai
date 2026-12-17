"""FastAPI application for ChurnGuard AI decision support."""

from __future__ import annotations

import os
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Annotated, Any

from fastapi import Depends, FastAPI, HTTPException, Query, Request

from churnguard import __version__
from churnguard.api.service import RiskBand, RiskService, ServiceError, SortOption

DEFAULT_SCORED_PATH = Path("data/processed/scored_accounts.parquet")
DEFAULT_MODEL_PATH = Path("models/model.joblib")


def get_service(request: Request) -> RiskService:
    """Return the application-scoped risk service loaded at startup."""
    service: RiskService = request.app.state.service
    return service


ServiceDep = Annotated[RiskService, Depends(get_service)]


def create_app(
    scored_path: str | Path | None = None, model_path: str | Path | None = None
) -> FastAPI:
    """Create the FastAPI app with configurable artifact paths."""
    resolved_scored = Path(
        scored_path or os.environ.get("CHURN_GUARD_SCORED_PATH", str(DEFAULT_SCORED_PATH))
    )
    resolved_model = Path(
        model_path or os.environ.get("CHURN_GUARD_MODEL_PATH", str(DEFAULT_MODEL_PATH))
    )

    @asynccontextmanager
    async def lifespan(app: FastAPI) -> AsyncIterator[None]:
        app.state.service = RiskService(resolved_scored, resolved_model)
        yield

    app = FastAPI(
        title="ChurnGuard AI API",
        version=__version__,
        description=(
            "Account-level 60-day churn risk scoring and explanation API for the fictional "
            "B2B SaaS company InsightFlow. All data is synthetic."
        ),
        lifespan=lifespan,
    )

    def get_service(request: Request) -> RiskService:
        service: RiskService = request.app.state.service
        return service

    @app.get("/health", tags=["system"])
    def health(service: ServiceDep) -> dict[str, Any]:
        return {
            "status": "ok",
            "service": "churnguard-api",
            "version": __version__,
            "model_name": service.bundle.metadata["model_name"],
            "scored_accounts": int(len(service.frame)),
            "snapshot_date": service.snapshot_date,
        }

    @app.get("/model/info", tags=["system"])
    def model_info(service: ServiceDep) -> dict[str, Any]:
        return service.model_info()

    @app.get("/accounts", tags=["accounts"])
    def list_accounts(
        service: ServiceDep,
        risk_band: Annotated[RiskBand | None, Query()] = None,
        plan: Annotated[str | None, Query()] = None,
        company_size: Annotated[str | None, Query()] = None,
        min_probability: Annotated[float | None, Query(ge=0.0, le=1.0)] = None,
        sort: Annotated[SortOption, Query()] = "probability_desc",
        limit: Annotated[int, Query(ge=1, le=200)] = 25,
        offset: Annotated[int, Query(ge=0)] = 0,
    ) -> dict[str, Any]:
        return service.list_accounts(
            risk_band=risk_band,
            plan=plan,
            company_size=company_size,
            min_probability=min_probability,
            sort=sort,
            limit=limit,
            offset=offset,
        )

    @app.get("/accounts/{account_id}", tags=["accounts"])
    def get_account(account_id: int, service: ServiceDep) -> dict[str, Any]:
        account = service.get_account(account_id)
        if account is None:
            raise HTTPException(status_code=404, detail=f"Account {account_id} not found")
        return account

    @app.get("/accounts/{account_id}/explanation", tags=["accounts"])
    def explain_account(
        account_id: int,
        service: ServiceDep,
        top_n: Annotated[int, Query(ge=1, le=20)] = 6,
    ) -> dict[str, Any]:
        explanation = service.explain_account(account_id, top_n=top_n)
        if explanation is None:
            raise HTTPException(status_code=404, detail=f"Account {account_id} not found")
        return explanation

    @app.get("/analytics/summary", tags=["analytics"])
    def analytics_summary(service: ServiceDep) -> dict[str, Any]:
        return service.analytics_summary()

    @app.get("/analytics/retention-scenario", tags=["analytics"])
    def retention_scenario(
        service: ServiceDep,
        risk_band: Annotated[RiskBand, Query()] = "high",
        contact_coverage_fraction: Annotated[float, Query(ge=0.0, le=1.0)] = 1.0,
        hypothetical_success_rate: Annotated[float, Query(ge=0.0, le=1.0)] = 0.20,
    ) -> dict[str, Any]:
        try:
            return service.retention_scenario(
                risk_band=risk_band,
                contact_coverage_fraction=contact_coverage_fraction,
                hypothetical_success_rate=hypothetical_success_rate,
            )
        except ServiceError as exc:
            raise HTTPException(status_code=422, detail=str(exc)) from exc

    return app


app = create_app()
