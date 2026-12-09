"""Query Service: Q1 to Q7, its own S1, /healthz and /metrics (brief 4.6). Reads a replica through `wallet_ro`.

Every Q route runs through `guarded_read`: the replica check and the read share one read-only
transaction on one connection (D185). Under PgBouncer's transaction pooling, a check run in its
own transaction would say nothing about the server that runs the next one.
"""

import csv
import io
from collections.abc import AsyncIterator, Awaitable, Callable
from contextlib import asynccontextmanager
from datetime import date
from typing import Annotated, Any, Final, TypeVar
from uuid import UUID

from fastapi import FastAPI, Query, Request
from fastapi.responses import JSONResponse, Response
from pydantic import BaseModel
from wallet_contract.errors import ErrorCode
from wallet_contract.models.query import MONTH_PATTERN, DirectionFilter
from wallet_contract.models.status import ServiceName

from wallet_services import cursor, events
from wallet_services.common import base_app, report_db_failure
from wallet_services.db import create_reader_pool, run_on
from wallet_services.errors import ApiError
from wallet_services.metrics import QUERY_REFUSED
from wallet_services.query import reads
from wallet_services.reads import read_transaction
from wallet_services.settings import ServiceSettings, need

T = TypeVar("T")
PoolFactory = Callable[[ServiceSettings, str], Awaitable[Any]]

GUARD: Final = "/* guard */ SELECT pg_is_in_recovery(), host(inet_server_addr())"
CSV_HEADER: Final = ("id", "created_at", "direction", "counterparty_id", "counterparty_name", "amount", "reference")
TRUNCATED_LINE: Final = f"# truncated at {reads.EXPORT_LIMIT} rows"

Limit20 = Annotated[int, Query(ge=1, le=100)]


async def guarded_read(pool: Any, route: str, read: Callable[[Any], Awaitable[T]]) -> T:
    """Run `read` only if this transaction's server is a replica. Nothing is latched: each request checks."""

    async def work(conn: Any) -> T:
        async with conn.transaction(readonly=True):  # asyncpg sends BEGIN READ ONLY
            in_recovery, server = await conn.fetchrow(GUARD)
            if not in_recovery:
                # Critical: a primary answering a Query read means the routing is wrong. Refuse this one request.
                QUERY_REFUSED.labels(route=route).inc()
                events.emit("query.refused", route=route, server=server)
                raise ApiError(503, ErrorCode.DB_UNAVAILABLE)
            return await read(conn)

    return await run_on(pool, work)


def _json(model: BaseModel) -> JSONResponse:
    return JSONResponse(status_code=200, content=model.model_dump(mode="json"))


def _render_csv(rows: list[Any], truncated: bool) -> str:
    out = io.StringIO()
    writer = csv.writer(out, lineterminator="\n")
    writer.writerow(CSV_HEADER)
    for row in rows:
        data = row.model_dump(mode="json")
        writer.writerow(["" if data[name] is None else data[name] for name in CSV_HEADER])
    if truncated:
        out.write(TRUNCATED_LINE + "\n")  # G6: a plain download link cannot see a header or status
    return out.getvalue()


def create_app(settings: ServiceSettings, *, pool_factory: PoolFactory = create_reader_pool) -> FastAPI:
    events.set_service(ServiceName.QUERY.value)
    password = need(settings.reader_password, "WALLET_READER_PASSWORD")

    @asynccontextmanager
    async def lifespan(app: FastAPI) -> AsyncIterator[None]:
        # The reader pool is app.state.pool, so S1 reports db_role from a replica.
        app.state.pool = await pool_factory(settings, password)
        events.emit("service.started", port=settings.port)
        try:
            yield
        finally:
            events.emit("service.stopping")
            await app.state.pool.close()

    app = base_app(ServiceName.QUERY, lifespan)

    async def serve(request: Request, route: str, read: Callable[[Any], Awaitable[T]]) -> T:
        try:
            return await guarded_read(request.app.state.pool, route, read)
        except ApiError as error:
            if error.pool is not None:  # a database failure; not a refusal, a 404 or a 422
                report_db_failure(error, route=route)
            raise

    def found(value: T | None, code: ErrorCode) -> T:
        if value is None:
            raise ApiError(404, code)
        return value

    @app.get("/api/query/accounts")
    async def q1(request: Request, limit: Annotated[int, Query(ge=1, le=50)] = 50,
                 cursor_: Annotated[str | None, Query(alias="cursor")] = None,
                 q: Annotated[str | None, Query(min_length=1, max_length=100)] = None) -> JSONResponse:
        after = cursor.decode("q1", cursor_) if cursor_ is not None else None  # 422 before any database work
        return _json(await serve(request, "q1", lambda conn: reads.list_accounts(conn, limit, after, q)))

    @app.get("/api/query/accounts/{account_id}")
    async def q2(account_id: UUID, request: Request) -> JSONResponse:
        account = await serve(request, "q2", lambda conn: reads.read_account(conn, account_id))
        return _json(found(account, ErrorCode.ACCOUNT_NOT_FOUND))

    @app.get("/api/query/accounts/{account_id}/transactions")
    async def q3(account_id: UUID, request: Request, direction: DirectionFilter | None = None, limit: Limit20 = 20,
                 cursor_: Annotated[str | None, Query(alias="cursor")] = None) -> JSONResponse:
        after = cursor.decode("q3", cursor_) if cursor_ is not None else None
        page = await serve(request, "q3", lambda conn: reads.history(conn, account_id, direction, limit, after))
        return _json(found(page, ErrorCode.ACCOUNT_NOT_FOUND))

    @app.get("/api/query/transactions/{transaction_id}")
    async def q4(transaction_id: UUID, request: Request) -> JSONResponse:
        transaction = await serve(request, "q4", lambda conn: read_transaction(conn, transaction_id))
        return _json(found(transaction, ErrorCode.TRANSACTION_NOT_FOUND))

    @app.get("/api/query/accounts/{account_id}/summary")
    async def q5(account_id: UUID, request: Request,
                 month: Annotated[str, Query(pattern=MONTH_PATTERN)]) -> JSONResponse:
        result = await serve(request, "q5", lambda conn: reads.summary(conn, account_id, month))
        return _json(found(result, ErrorCode.ACCOUNT_NOT_FOUND))

    @app.get("/api/query/accounts/{account_id}/export.csv")
    async def q6(account_id: UUID, request: Request, from_: Annotated[date, Query(alias="from")],
                 to: Annotated[date, Query()]) -> Response:
        # Errors stay JSON envelopes (README rule 2); only a 200 is CSV.
        result = await serve(request, "q6", lambda conn: reads.export_rows(conn, account_id, from_, to))
        rows, truncated = found(result, ErrorCode.ACCOUNT_NOT_FOUND)
        return Response(content=_render_csv(rows, truncated), media_type="text/csv")

    @app.get("/api/query/accounts/{account_id}/recipients")
    async def q7(account_id: UUID, request: Request,
                 limit: Annotated[int, Query(ge=1, le=10)] = 5) -> JSONResponse:
        result = await serve(request, "q7", lambda conn: reads.recipients(conn, account_id, limit))
        return _json(found(result, ErrorCode.ACCOUNT_NOT_FOUND))

    return app
