"""Account Service: A1, A2, its own S1, /healthz and /metrics (brief C2, 4.9). The primary through `wallet_rw`."""

import uuid
from collections.abc import AsyncIterator, Awaitable, Callable
from contextlib import asynccontextmanager
from typing import Any, Final
from uuid import UUID

from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse
from wallet_contract.errors import ErrorCode
from wallet_contract.models.accounts import Account, AccountCreate
from wallet_contract.models.status import ServiceName

from wallet_services import events
from wallet_services.common import base_app, report_db_failure
from wallet_services.db import create_writer_pool, run_on
from wallet_services.errors import ApiError
from wallet_services.settings import ServiceSettings, need

PoolFactory = Callable[[ServiceSettings, str], Awaitable[Any]]

_SELECT_ACCOUNT = "SELECT id, owner_name, currency, balance, created_at, updated_at FROM accounts WHERE id = $1"

# A1: balance 0, created_at = updated_at = now() from the column defaults (one statement, one now()).
A1_INSERT: Final = """/* a1-insert */
INSERT INTO accounts (id, owner_name, currency, balance) VALUES ($1, $2, $3, 0)
ON CONFLICT (id) DO NOTHING
RETURNING id, owner_name, currency, balance, created_at, updated_at
"""
A1_READ: Final = "/* a1-read */ SELECT id, owner_name, currency, balance, created_at, updated_at FROM accounts WHERE id = $1"


async def open_account(conn: Any, body: AccountCreate) -> tuple[int, Account]:
    """201 for a new account; 200 for a repeat with the same name and currency; 409 otherwise (README rule 4)."""
    account_id = body.id or uuid.uuid4()
    row = await conn.fetchrow(A1_INSERT, account_id, body.owner_name, body.currency)
    if row is not None:
        return 201, Account(**dict(row))
    existing = await conn.fetchrow(A1_READ, account_id)
    if existing is None or (existing["owner_name"], existing["currency"]) != (body.owner_name, body.currency):
        raise ApiError(409, ErrorCode.IDEMPOTENCY_CONFLICT)
    return 200, Account(**dict(existing))


async def read_account(pool: Any, account_id: UUID) -> Any:
    return await run_on(pool, lambda conn: conn.fetchrow(_SELECT_ACCOUNT, account_id))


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

    @app.post("/api/accounts")
    async def create_account(body: AccountCreate, request: Request) -> JSONResponse:
        try:
            status, account = await run_on(request.app.state.pool, lambda conn: open_account(conn, body))
        except ApiError as error:
            if error.pool is not None:  # a database failure, not a 409
                report_db_failure(error, route="a1")
            raise
        return JSONResponse(status_code=status, content=account.model_dump(mode="json"))

    @app.get("/api/accounts/{account_id}")
    async def get_account(account_id: UUID, request: Request) -> JSONResponse:
        try:
            row = await read_account(request.app.state.pool, account_id)
        except ApiError as error:
            report_db_failure(error, route="a2")
            raise
        if row is None:
            raise ApiError(404, ErrorCode.ACCOUNT_NOT_FOUND)
        return account_response(row)

    return app
