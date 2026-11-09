"""Transaction Service: T1, its own S1, /healthz and /metrics (brief C3). No N1 call in step 3."""

from collections.abc import AsyncIterator, Awaitable, Callable
from contextlib import asynccontextmanager
from typing import Any

import httpx2
from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse
from wallet_contract.errors import ErrorCode
from wallet_contract.models.status import ServiceName
from wallet_contract.models.transactions import TransferCreate

from wallet_services import events
from wallet_services.common import base_app
from wallet_services.db import create_writer_pool
from wallet_services.errors import ApiError
from wallet_services.http import make_client
from wallet_services.settings import ServiceSettings, need
from wallet_services.transaction.logic import check_accounts, run_transfer

PoolFactory = Callable[[ServiceSettings, str], Awaitable[Any]]


def _report(error: ApiError) -> None:
    if error.status < 500:
        events.emit("transfer.rejected", code=error.code.value)
        return
    cause = error.cause
    events.emit(
        "transfer.failed",
        code=error.code.value,
        phase=error.phase,
        exception=type(cause).__name__ if cause else None,
        sqlstate=getattr(cause, "sqlstate", None),
    )


def create_app(
    settings: ServiceSettings,
    *,
    pool_factory: PoolFactory = create_writer_pool,
    transport: httpx2.AsyncBaseTransport | None = None,
) -> FastAPI:
    events.set_service(ServiceName.TRANSACTION.value)
    account_url = need(settings.account_url, "WALLET_ACCOUNT_URL")
    password = need(settings.writer_password, "WALLET_WRITER_PASSWORD")

    @asynccontextmanager
    async def lifespan(app: FastAPI) -> AsyncIterator[None]:
        app.state.pool = await pool_factory(settings, password)
        app.state.client = make_client(account_url, transport=transport)
        events.emit("service.started", port=settings.port)
        try:
            yield
        finally:
            events.emit("service.stopping")
            await app.state.client.aclose()
            await app.state.pool.close()

    app = base_app(ServiceName.TRANSACTION, lifespan)

    @app.post("/api/transfers")
    async def create_transfer(body: TransferCreate, request: Request) -> JSONResponse:
        try:
            if body.from_account_id == body.to_account_id:
                raise ApiError(422, ErrorCode.SAME_ACCOUNT)
            await check_accounts(request.app.state.client, body.from_account_id, body.to_account_id)
            status, transfer = await run_transfer(request.app.state.pool, body)
        except ApiError as error:
            _report(error)
            raise
        # No event for a success (brief Section 3.3, item 3).
        return JSONResponse(status_code=status, content=transfer.model_dump(mode="json"))

    return app
