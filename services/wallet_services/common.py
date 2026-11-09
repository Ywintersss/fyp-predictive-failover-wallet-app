"""What every service shares: middleware, handlers, /healthz, /metrics and its own S1 path (brief C1)."""

import time
from collections.abc import Callable
from contextlib import AbstractAsyncContextManager
from datetime import UTC, datetime
from typing import Any

from fastapi import FastAPI, Request
from prometheus_client import make_asgi_app
from wallet_contract.models.status import DbRole, ServiceName, ServiceStatus

from wallet_services.context import RequestContextMiddleware
from wallet_services.db import failure_attrs, run_on
from wallet_services.errors import ApiError, install_handlers
from wallet_services.events import emit
from wallet_services.metrics import initialise_series

Lifespan = Callable[[FastAPI], AbstractAsyncContextManager[None]]


def report_db_failure(error: ApiError, *, route: str) -> None:
    """Explain a database failure (db.failed: A2, S1, the Query and Notification routes). db_failure() counted it."""
    emit("db.failed", route=route, **failure_attrs(error))


async def check_status(pool: Any, service: ServiceName) -> ServiceStatus:
    """S1: one timed `pg_is_in_recovery()`. Any error is reported as unreachable, never raised."""
    started = time.perf_counter()
    try:
        in_recovery = await run_on(pool, lambda conn: conn.fetchval("SELECT pg_is_in_recovery()"))
    except ApiError as error:  # S1 always answers 200 (G7)
        report_db_failure(error, route="s1")
        return ServiceStatus(
            service=service, db_reachable=False, db_role=DbRole.UNKNOWN, latency_ms=None, checked_at=datetime.now(UTC)
        )
    latency_ms = round((time.perf_counter() - started) * 1000)
    return ServiceStatus(
        service=service,
        db_reachable=True,
        db_role=DbRole.REPLICA if in_recovery else DbRole.PRIMARY,
        latency_ms=latency_ms,
        checked_at=datetime.now(UTC),
    )


def base_app(service: ServiceName, lifespan: Lifespan) -> FastAPI:
    """A FastAPI app with the shared pieces. The service adds its own routes."""
    # No docs or OpenAPI routes: the contract package owns the spec.
    app = FastAPI(lifespan=lifespan, openapi_url=None, docs_url=None, redoc_url=None)
    install_handlers(app)
    app.add_middleware(RequestContextMiddleware)

    @app.get("/healthz")
    async def healthz() -> dict[str, str]:
        # Never touches the database (contract README rule 9).
        return {"status": "ok"}

    # Each service serves only its own exact S1 path (G9).
    @app.get(f"/api/status/{service.value}", response_model=ServiceStatus)
    async def status(request: Request) -> ServiceStatus:
        return await check_status(request.app.state.pool, service)

    app.mount("/metrics", make_asgi_app())
    initialise_series()  # every known series at 0 from the first scrape
    return app
