"""Transaction Service: T1, its own S1, /healthz and /metrics (brief C3), and the N1 call (D187)."""

from collections.abc import AsyncIterator, Awaitable, Callable
from contextlib import asynccontextmanager
from typing import Any

import httpx2
from fastapi import BackgroundTasks, FastAPI, Request
from fastapi.responses import JSONResponse
from wallet_contract.errors import ErrorCode
from wallet_contract.models.status import ServiceName
from wallet_contract.models.transactions import TransferCreate

from wallet_services import events
from wallet_services.common import base_app
from wallet_services.db import create_writer_pool, failure_attrs
from wallet_services.errors import ApiError
from wallet_services.http import make_client
from wallet_services.settings import ServiceSettings, need
from wallet_services.transaction.logic import check_accounts, run_transfer
from wallet_services.transaction.notify import send_notification

PoolFactory = Callable[[ServiceSettings, str], Awaitable[Any]]


def _report(error: ApiError) -> None:
    if error.status < 500:
        events.emit("transfer.rejected", code=error.code.value)
        return
    events.emit("transfer.failed", **failure_attrs(error))


def create_app(
    settings: ServiceSettings,
    *,
    pool_factory: PoolFactory = create_writer_pool,
    transport: httpx2.AsyncBaseTransport | None = None,
    notification_transport: httpx2.AsyncBaseTransport | None = None,
) -> FastAPI:
    events.set_service(ServiceName.TRANSACTION.value)
    account_url = need(settings.account_url, "WALLET_ACCOUNT_URL")
    notification_url = need(settings.notification_url, "WALLET_NOTIFICATION_URL")
    password = need(settings.writer_password, "WALLET_WRITER_PASSWORD")

    @asynccontextmanager
    async def lifespan(app: FastAPI) -> AsyncIterator[None]:
        app.state.pool = await pool_factory(settings, password)
        app.state.client = make_client(account_url, transport=transport)
        # A second client of its own for N1: 2 s, no proxy variables, no retries (D187).
        app.state.notifier = make_client(notification_url, transport=notification_transport)
        events.emit("service.started", port=settings.port)
        try:
            yield
        finally:
            events.emit("service.stopping")
            await app.state.client.aclose()
            await app.state.notifier.aclose()
            await app.state.pool.close()

    app = base_app(ServiceName.TRANSACTION, lifespan)

    @app.post("/api/transfers")
    async def create_transfer(body: TransferCreate, request: Request, background: BackgroundTasks) -> JSONResponse:
        try:
            if body.from_account_id == body.to_account_id:
                raise ApiError(422, ErrorCode.SAME_ACCOUNT)
            await check_accounts(request.app.state.client, body.from_account_id, body.to_account_id)
            status, transfer = await run_transfer(request.app.state.pool, body)
        except ApiError as error:
            _report(error)
            raise
        if status == 201:
            # Only a newly committed transfer, never a 200 repeat: FastAPI runs this after the body is sent.
            background.add_task(send_notification, request.app.state.notifier, transfer)
        # No event for a success (brief Section 3.3, item 3).
        return JSONResponse(status_code=status, content=transfer.model_dump(mode="json"))

    return app
