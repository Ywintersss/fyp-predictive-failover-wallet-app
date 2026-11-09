"""Account Service: A2, its own S1, /healthz and /metrics (brief C2). Reads the primary through `wallet_rw`."""

from collections.abc import AsyncIterator, Awaitable, Callable
from contextlib import asynccontextmanager
from typing import Any
from uuid import UUID

from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse
from wallet_contract.errors import ErrorCode
from wallet_contract.models.accounts import Account
from wallet_contract.models.status import ServiceName

from wallet_services import events
from wallet_services.common import base_app, report_db_failure
from wallet_services.db import ACQUIRE_TIMEOUT_S, classify_db_error, create_writer_pool, status_for
from wallet_services.errors import ApiError
from wallet_services.settings import ServiceSettings, need

PoolFactory = Callable[[ServiceSettings, str], Awaitable[Any]]

_SELECT_ACCOUNT = "SELECT id, owner_name, currency, balance, created_at, updated_at FROM accounts WHERE id = $1"


async def read_account(pool: Any, account_id: UUID) -> Any:
    async with pool.acquire(timeout=ACQUIRE_TIMEOUT_S) as conn:
        return await conn.fetchrow(_SELECT_ACCOUNT, account_id)


def account_response(row: Any) -> JSONResponse:
    account = Account(**dict(row))
    return JSONResponse(status_code=200, content=account.model_dump(mode="json"))


def create_app(settings: ServiceSettings, *, pool_factory: PoolFactory = create_writer_pool) -> FastAPI:
    events.set_service(ServiceName.ACCOUNT.value)
    password = need(settings.writer_password, "WALLET_WRITER_PASSWORD")

    @asynccontextmanager
    async def lifespan(app: FastAPI) -> AsyncIterator[None]:
        # min_size=0: start-up never waits for the database.
        app.state.pool = await pool_factory(settings, password)
        events.emit("service.started", port=settings.port)
        try:
            yield
        finally:
            events.emit("service.stopping")
            await app.state.pool.close()

    app = base_app(ServiceName.ACCOUNT, lifespan)

    @app.get("/api/accounts/{account_id}")
    async def get_account(account_id: UUID, request: Request) -> JSONResponse:
        try:
            row = await read_account(request.app.state.pool, account_id)
        except Exception as exc:
            report_db_failure(exc, route="a2")
            code = classify_db_error(exc)
            raise ApiError(status_for(code), code, cause=exc) from exc
        if row is None:
            raise ApiError(404, ErrorCode.ACCOUNT_NOT_FOUND)
        return account_response(row)

    return app
