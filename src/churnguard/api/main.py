"""FastAPI application for Averta decision support."""

from __future__ import annotations

import csv
import io
import os
from collections.abc import AsyncIterator, Iterator
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Annotated, Any, Literal

from fastapi import Depends, FastAPI, HTTPException, Query, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, RedirectResponse, StreamingResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from churnguard import __version__
from churnguard.api import assistant
from churnguard.api.service import (
    RiskBand,
    RiskService,
    ServiceError,
    SortOption,
    release_unused_memory,
)

DEFAULT_SCORED_PATH = Path("data/processed/scored_accounts.parquet")
DEFAULT_MODEL_PATH = Path("models/model.joblib")
DEFAULT_DATASET_DIR = Path("data/processed")
DEFAULT_MODELING_REPORT_PATH = Path("reports/modeling_report.json")
DEFAULT_EXPLAIN_REPORT_PATH = Path("reports/explainability_report.json")
DEFAULT_CORS_ORIGINS = (
    "http://localhost:5173",
    "http://127.0.0.1:5173",
    "http://localhost:3000",
    "http://127.0.0.1:3000",
    "http://localhost:8501",
    "http://127.0.0.1:8501",
)


def get_service(request: Request) -> RiskService:
    """Return the application-scoped risk service loaded at startup."""
    service: RiskService = request.app.state.service
    return service


ServiceDep = Annotated[RiskService, Depends(get_service)]


class AssistantHistoryMessage(BaseModel):
    """One prior Ask Averta turn. Assistant content is the raw OpenUI Lang program."""

    role: Literal["user", "assistant"]
    content: str = Field(min_length=1, max_length=12000)


class AssistantAskRequest(BaseModel):
    """Request body for Ask Averta (OpenUI generative-UI assistant)."""

    question: str = Field(min_length=2, max_length=600)
    demo: bool = False
    history: list[AssistantHistoryMessage] = Field(default_factory=list, max_length=6)


def _client_key(request: Request) -> str:
    forwarded = request.headers.get("x-forwarded-for", "")
    return (forwarded.split(",")[0].strip() if forwarded else "") or (
        request.client.host if request.client else "unknown"
    )


def create_app(
    scored_path: str | Path | None = None,
    model_path: str | Path | None = None,
    *,
    history_path: str | Path | None = None,
    dataset_dir: str | Path | None = None,
    modeling_report_path: str | Path | None = None,
    explainability_report_path: str | Path | None = None,
    static_dir: str | Path | None = None,
) -> FastAPI:
    """Create the FastAPI app with configurable artifact paths.

    When the frontend production build is present (explicit ``static_dir`` or the
    ``AVERTA_STATIC_DIR`` environment variable, default ``frontend/dist``), the app also serves
    the SPA on the same origin so one container can host API + UI without CORS.
    """
    resolved_scored = Path(
        scored_path or os.environ.get("CHURN_GUARD_SCORED_PATH", str(DEFAULT_SCORED_PATH))
    )
    resolved_model = Path(
        model_path or os.environ.get("CHURN_GUARD_MODEL_PATH", str(DEFAULT_MODEL_PATH))
    )
    resolved_history = Path(history_path) if history_path is not None else None
    resolved_dataset_dir = Path(
        dataset_dir
        or os.environ.get(
            "CHURN_GUARD_DATASET_DIR", str(resolved_scored.parent or DEFAULT_DATASET_DIR)
        )
    )
    resolved_modeling_report = Path(
        modeling_report_path
        or os.environ.get("CHURN_GUARD_MODELING_REPORT", str(DEFAULT_MODELING_REPORT_PATH))
    )
    resolved_explain_report = Path(
        explainability_report_path
        or os.environ.get("CHURN_GUARD_EXPLAINABILITY_REPORT", str(DEFAULT_EXPLAIN_REPORT_PATH))
    )
    origins = [
        origin.strip()
        for origin in os.environ.get(
            "CHURN_GUARD_CORS_ORIGINS", ",".join(DEFAULT_CORS_ORIGINS)
        ).split(",")
        if origin.strip()
    ]
    resolved_static = Path(
        static_dir
        if static_dir is not None
        else os.environ.get("AVERTA_STATIC_DIR", "frontend/dist")
    )

    @asynccontextmanager
    async def lifespan(app: FastAPI) -> AsyncIterator[None]:
        app.state.service = RiskService(
            resolved_scored,
            resolved_model,
            history_path=resolved_history,
            dataset_dir=resolved_dataset_dir,
            modeling_report_path=resolved_modeling_report,
            explainability_report_path=resolved_explain_report,
        )
        yield

    app = FastAPI(
        title="Averta API",
        version=__version__,
        description=(
            "Account-level 60-day churn risk scoring, portfolio analytics, explanations, and "
            "model transparency API for the fictional B2B SaaS company InsightFlow. All data is "
            "synthetic."
        ),
        lifespan=lifespan,
    )
    app.add_middleware(
        CORSMiddleware,
        allow_origins=origins,
        allow_credentials=False,
        allow_methods=["GET", "POST", "OPTIONS"],
        allow_headers=["*"],
    )

    # Heavy analytics handlers allocate large transient frames; release unused allocator pages
    # afterwards so resident memory stays inside 512 MB free hosting instances.
    from starlette.concurrency import run_in_threadpool

    heavy_paths = {
        "/analytics/mrr-at-risk-history",
        "/analytics/segments",
        "/analytics/cohorts",
        "/model/drift",
        "/model/threshold-analysis",
    }

    @app.middleware("http")
    async def memory_hygiene_middleware(request: Request, call_next: Any) -> Any:
        response = await call_next(request)
        if request.url.path in heavy_paths:
            await run_in_threadpool(release_unused_memory)
        return response

    def _service_error(exc: ServiceError) -> HTTPException:
        return HTTPException(status_code=503, detail=str(exc))

    @app.get("/health", tags=["system"])
    def health(service: ServiceDep) -> dict[str, Any]:
        return {
            "status": "ok",
            "service": "churnguard-api",
            "version": __version__,
            "model_name": service.bundle.metadata["model_name"],
            "scored_accounts": int(len(service.frame)),
            "snapshot_date": service.snapshot_date,
            "history_rows": int(len(service.history)),
            "history_snapshots": int(service.history["snapshot_date"].nunique()),
        }

    @app.get("/model/info", tags=["system"])
    def model_info(service: ServiceDep) -> dict[str, Any]:
        return service.model_info()

    # ------------------------------------------------------------------
    # Accounts
    # ------------------------------------------------------------------
    @app.get("/accounts", tags=["accounts"])
    def list_accounts(
        service: ServiceDep,
        risk_band: Annotated[RiskBand | None, Query()] = None,
        plan: Annotated[str | None, Query()] = None,
        company_size: Annotated[str | None, Query()] = None,
        billing_cycle: Annotated[str | None, Query()] = None,
        min_probability: Annotated[float | None, Query(ge=0.0, le=1.0)] = None,
        search: Annotated[str | None, Query(max_length=50)] = None,
        sort: Annotated[SortOption, Query()] = "probability_desc",
        limit: Annotated[int, Query(ge=1, le=200)] = 25,
        offset: Annotated[int, Query(ge=0)] = 0,
    ) -> dict[str, Any]:
        return service.list_accounts(
            risk_band=risk_band,
            plan=plan,
            company_size=company_size,
            billing_cycle=billing_cycle,
            min_probability=min_probability,
            search=search,
            sort=sort,
            limit=limit,
            offset=offset,
        )

    @app.get("/accounts/export.csv", tags=["accounts"])
    def export_accounts_csv(
        service: ServiceDep,
        risk_band: Annotated[RiskBand | None, Query()] = None,
        plan: Annotated[str | None, Query()] = None,
        company_size: Annotated[str | None, Query()] = None,
        billing_cycle: Annotated[str | None, Query()] = None,
        min_probability: Annotated[float | None, Query(ge=0.0, le=1.0)] = None,
        search: Annotated[str | None, Query(max_length=50)] = None,
        sort: Annotated[SortOption, Query()] = "priority_desc",
    ) -> StreamingResponse:
        """Stream all accounts matching the Accounts Explorer filters as CSV."""
        columns = (
            "risk_rank",
            "account_id",
            "plan_code",
            "billing_cycle",
            "company_size",
            "industry",
            "mrr",
            "churn_probability",
            "risk_band",
            "priority_score",
            "renewal_date",
            "days_to_renewal",
            "risk_delta_30d",
            "top_driver",
        )

        def rows() -> Iterator[str]:
            buffer = io.StringIO()
            writer = csv.writer(buffer, lineterminator="\n")
            writer.writerow(columns)
            yield buffer.getvalue()
            buffer.seek(0)
            buffer.truncate(0)
            for item in service.iter_account_exports(
                risk_band=risk_band,
                plan=plan,
                company_size=company_size,
                billing_cycle=billing_cycle,
                min_probability=min_probability,
                search=search,
                sort=sort,
            ):
                writer.writerow(
                    ["" if item.get(column) is None else item.get(column) for column in columns]
                )
                yield buffer.getvalue()
                buffer.seek(0)
                buffer.truncate(0)

        filename = f"averta_accounts_{service.snapshot_date}.csv"
        return StreamingResponse(
            rows(),
            media_type="text/csv; charset=utf-8",
            headers={
                "Content-Disposition": f'attachment; filename="{filename}"',
                "Cache-Control": "no-store",
            },
        )

    @app.get("/accounts/{account_id}", tags=["accounts"])
    def get_account(account_id: int, service: ServiceDep) -> dict[str, Any]:
        account = service.get_account(account_id)
        if account is None:
            raise HTTPException(status_code=404, detail=f"Account {account_id} not found")
        return account

    @app.get("/accounts/{account_id}/history", tags=["accounts"])
    def get_account_history(account_id: int, service: ServiceDep) -> dict[str, Any]:
        history = service.get_account_history(account_id)
        if history is None:
            raise HTTPException(status_code=404, detail=f"Account {account_id} not found")
        return history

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

    # ------------------------------------------------------------------
    # Portfolio analytics
    # ------------------------------------------------------------------
    @app.get("/analytics/summary", tags=["analytics"])
    def analytics_summary(service: ServiceDep) -> dict[str, Any]:
        return service.analytics_summary()

    @app.get("/analytics/mrr-at-risk-history", tags=["analytics"])
    def mrr_at_risk_history(
        service: ServiceDep,
        plan: Annotated[str | None, Query()] = None,
        company_size: Annotated[str | None, Query()] = None,
        billing_cycle: Annotated[str | None, Query()] = None,
    ) -> dict[str, Any]:
        return service.mrr_at_risk_history(
            plan=plan, company_size=company_size, billing_cycle=billing_cycle
        )

    @app.get("/analytics/renewals", tags=["analytics"])
    def renewal_calendar(
        service: ServiceDep,
        plan: Annotated[str | None, Query()] = None,
        company_size: Annotated[str | None, Query()] = None,
        billing_cycle: Annotated[str | None, Query()] = None,
        months: Annotated[int, Query(ge=1, le=24)] = 12,
    ) -> dict[str, Any]:
        return service.renewal_calendar(
            plan=plan, company_size=company_size, billing_cycle=billing_cycle, months=months
        )

    @app.get("/analytics/segments", tags=["analytics"])
    def segments_summary(service: ServiceDep) -> dict[str, Any]:
        return service.segments_summary()

    @app.get("/analytics/risk-value-matrix", tags=["analytics"])
    def risk_value_matrix(service: ServiceDep) -> dict[str, Any]:
        return service.risk_value_matrix()

    @app.get("/analytics/risk-movers", tags=["analytics"])
    def risk_movers(
        service: ServiceDep,
        direction: Annotated[Literal["up", "down"], Query()] = "up",
        limit: Annotated[int, Query(ge=1, le=50)] = 10,
        plan: Annotated[str | None, Query()] = None,
        company_size: Annotated[str | None, Query()] = None,
        billing_cycle: Annotated[str | None, Query()] = None,
    ) -> dict[str, Any]:
        return service.risk_movers(
            direction=direction,
            limit=limit,
            plan=plan,
            company_size=company_size,
            billing_cycle=billing_cycle,
        )

    @app.get("/analytics/cohorts", tags=["analytics"])
    def cohort_analysis(
        service: ServiceDep,
        max_months: Annotated[int, Query(ge=3, le=24)] = 12,
    ) -> dict[str, Any]:
        return service.cohort_analysis(max_months=max_months)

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

    # ------------------------------------------------------------------
    # Model transparency (Model Lab)
    # ------------------------------------------------------------------
    @app.get("/model/report", tags=["model"])
    def modeling_report(service: ServiceDep) -> dict[str, Any]:
        try:
            return service.modeling_report()
        except ServiceError as exc:
            raise _service_error(exc) from exc

    @app.get("/model/explain", tags=["model"])
    def explainability_report(service: ServiceDep) -> dict[str, Any]:
        try:
            return service.explainability_report()
        except ServiceError as exc:
            raise _service_error(exc) from exc

    @app.get("/model/dataset", tags=["model"])
    def dataset_overview(service: ServiceDep) -> dict[str, Any]:
        try:
            return service.dataset_overview()
        except ServiceError as exc:
            raise _service_error(exc) from exc

    @app.get("/model/threshold-analysis", tags=["model"])
    def threshold_analysis(
        service: ServiceDep,
        cost_false_negative: Annotated[float, Query(gt=0.0, le=1_000_000.0)] = 2400.0,
        cost_false_positive: Annotated[float, Query(ge=0.0, le=1_000_000.0)] = 150.0,
        capacity_fraction: Annotated[float, Query(gt=0.0, le=1.0)] = 0.05,
    ) -> dict[str, Any]:
        try:
            return service.threshold_analysis(
                cost_false_negative=cost_false_negative,
                cost_false_positive=cost_false_positive,
                capacity_fraction=capacity_fraction,
            )
        except ServiceError as exc:
            raise _service_error(exc) from exc

    @app.get("/model/drift", tags=["model"])
    def model_drift(service: ServiceDep) -> dict[str, Any]:
        return service.model_drift()

    # ------------------------------------------------------------------
    # Ask Averta (OpenUI generative-UI assistant)
    # ------------------------------------------------------------------
    @app.get("/assistant/status", tags=["assistant"])
    def assistant_status() -> dict[str, Any]:
        return assistant.status()

    @app.post("/assistant/ask", tags=["assistant"])
    def assistant_ask(
        payload: AssistantAskRequest, request: Request, service: ServiceDep
    ) -> dict[str, Any]:
        try:
            return assistant.ask(
                service,
                question=payload.question,
                demo=payload.demo,
                client_key=_client_key(request),
                history=[message.model_dump() for message in payload.history],
            )
        except assistant.AssistantError as exc:
            raise HTTPException(status_code=exc.status_code, detail=str(exc)) from exc

    @app.post("/assistant/ask/stream", tags=["assistant"])
    async def assistant_ask_stream(
        payload: AssistantAskRequest, request: Request, service: ServiceDep
    ) -> StreamingResponse:
        try:
            session = await assistant.open_stream(
                service,
                question=payload.question,
                demo=payload.demo,
                client_key=_client_key(request),
                history=[message.model_dump() for message in payload.history],
            )
        except assistant.AssistantError as exc:
            raise HTTPException(status_code=exc.status_code, detail=str(exc)) from exc
        return StreamingResponse(
            session.events(),
            media_type="text/event-stream",
            headers={
                "Cache-Control": "no-cache",
                "X-Accel-Buffering": "no",
            },
        )

    # ------------------------------------------------------------------
    # Optional same-origin frontend (single-container / free hosting)
    # ------------------------------------------------------------------
    index_file = resolved_static / "index.html"
    if index_file.is_file():
        static_root = resolved_static.resolve()
        assets_dir = resolved_static / "assets"
        if assets_dir.is_dir():
            app.mount("/assets", StaticFiles(directory=assets_dir), name="frontend-assets")

        # SPA documents live under /app/* plus the public marketing routes. API endpoints
        # (including /accounts and /accounts/{id}) keep their root paths, so an app route can
        # never collide with a JSON endpoint. SPA HTML is never cached by browsers/intermediaries.
        marketing_routes = ("/", "/product", "/model-and-data", "/about", "/updates")
        legacy_spa_redirects = ("/accounts", "/cohorts", "/model", "/assistant")
        spa_document_headers = {"Cache-Control": "no-store", "Vary": "Accept"}

        def _is_spa_route(path: str) -> bool:
            return path in marketing_routes or path == "/app" or path.startswith("/app/")

        def _is_legacy_app_path(path: str) -> bool:
            if path in legacy_spa_redirects:
                return True
            # Only numeric Account 360 paths redirect; /accounts/export.csv stays an API route.
            return (
                path.startswith("/accounts/")
                and path.count("/") == 2
                and path.removeprefix("/accounts/").isdigit()
            )

        @app.middleware("http")
        async def spa_document_middleware(request: Request, call_next: Any) -> Any:
            # Browser navigations (Accept: text/html) to client-side routes return the SPA shell;
            # legacy app URLs redirect to /app/... preserving their query string. API fetches send
            # Accept: application/json and always reach the JSON routes underneath.
            if request.method == "GET":
                accept = request.headers.get("accept", "")
                is_html_navigation = "text/html" in accept
                path = request.url.path
                if is_html_navigation and _is_legacy_app_path(path):
                    target = f"/app{path}"
                    if request.url.query:
                        target = f"{target}?{request.url.query}"
                    return RedirectResponse(url=target, status_code=302)
                if path == "/demo" and is_html_navigation:
                    return RedirectResponse(url="/app", status_code=302)
                if is_html_navigation and _is_spa_route(path):
                    return FileResponse(index_file, headers=spa_document_headers)
            return await call_next(request)

        @app.get("/{full_path:path}", include_in_schema=False)
        def serve_frontend(full_path: str) -> FileResponse:
            if full_path:
                candidate = (resolved_static / full_path).resolve()
                if candidate.is_file() and (
                    candidate == static_root or static_root in candidate.parents
                ):
                    return FileResponse(candidate)
            return FileResponse(index_file, headers=spa_document_headers)

    return app


app = create_app()
