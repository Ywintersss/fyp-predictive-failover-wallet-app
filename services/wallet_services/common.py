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
from wallet_services.db import ACQUIRE_TIMEOUT_S, classify_db_error
from wallet_services.errors import install_handlers
from wallet_services.events import emit
from wallet_services.metrics import DB_ERRORS

Lifespan = Callable[[FastAPI], AbstractAsyncContextManager[None]]


def report_db_failure(exc: BaseException, *, route: str) -> None:
    """Count and explain a database failure (db.failed is emitted by A2 and S1)."""
    code = classify_db_error(exc)
    DB_ERRORS.labels(code=code.value).inc()
    emit("db.failed", route=route, code=code.value, exception=type(exc).__name__, sqlstate=getattr(exc, "sqlstate", None))


async def check_status(pool: Any, service: ServiceName) -> ServiceStatus:
    """S1: one timed `pg_is_in_recovery()`. Any error is reported as unreachable, never raised."""
    started = time.perf_counter()
    try:
        async with pool.acquire(timeout=ACQUIRE_TIMEOUT_S) as conn:
            in_recovery = await conn.fetchval("SELECT pg_is_in_recovery()")
    except Exception as exc:  # noqa: BLE001  # S1 always answers 200 (G7)
        report_db_failure(exc, route="s1")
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
    return app
