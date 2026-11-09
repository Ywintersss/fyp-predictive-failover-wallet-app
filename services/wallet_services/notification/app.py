"""Notification Service: N1, N2, N3, its own S1, /healthz and /metrics (brief 4.7).

Everything reads and writes the primary through the writer pool (`wallet_rw`, `wallet_writer`,
D189), so a "Mark all as read" is visible on the next N2.
"""

import uuid
from collections.abc import AsyncIterator, Awaitable, Callable
from contextlib import asynccontextmanager
from typing import Annotated, Any, Final, TypeVar
from uuid import UUID

import asyncpg
from fastapi import FastAPI, Query, Request
from fastapi.responses import JSONResponse, Response
from wallet_contract.errors import ErrorCode
from wallet_contract.models.internal import N1_PATH, NotificationCreate
from wallet_contract.models.notifications import MarkReadRequest, MarkReadResult, Notification, NotificationPage
from wallet_contract.models.status import ServiceName

from wallet_services import cursor, events
from wallet_services.common import base_app, report_db_failure
from wallet_services.db import create_writer_pool, run_on
from wallet_services.errors import ApiError
from wallet_services.settings import ServiceSettings, need

T = TypeVar("T")
PoolFactory = Callable[[ServiceSettings, str], Awaitable[Any]]

# Idempotent on the pair (D187). A repeat with a different body keeps the first row (CC-115).
N1: Final = """/* n1 */
INSERT INTO notifications (id, account_id, transaction_id, message, amount) VALUES ($1, $2, $3, $4, $5)
ON CONFLICT (transaction_id, account_id) DO NOTHING
"""

_N2_COLUMNS: Final = "id, account_id, transaction_id, message, amount, read_at, created_at"


def _n2(tag: str, key: str) -> str:
    """The page and the unread count in one statement, so both come from one snapshot (CC-122).

    The count is a one-row scalar subquery LEFT JOINed to the page: an empty page is still one
    row, with the count and every page column null.
    """
    return f"""/* {tag} */
WITH page AS (SELECT {_N2_COLUMNS} FROM notifications WHERE account_id = $1{key}
              ORDER BY created_at DESC, id DESC LIMIT $2)
SELECT c.unread, p.* FROM
  (SELECT count(*) AS unread FROM notifications WHERE account_id = $1 AND read_at IS NULL) c
LEFT JOIN page p ON true
ORDER BY p.created_at DESC, p.id DESC
"""


N2_FIRST: Final = _n2("n2-first", "")
N2_NEXT: Final = _n2("n2-next", " AND (created_at, id) < ($3, $4)")

# README rule 13: every notification of the account at or before up_to_id, by (created_at, id).
# One statement: the outer SELECT sees the rows as they were before the UPDATE, so unread is
# the count before minus the rows this call marked.
N3: Final = """/* n3 */
WITH t AS (SELECT created_at, id FROM notifications WHERE id = $2 AND account_id = $1),
marked AS (
  UPDATE notifications n SET read_at = now() FROM t
  WHERE n.account_id = $1 AND n.read_at IS NULL AND (n.created_at, n.id) <= (t.created_at, t.id)
  RETURNING n.id
)
SELECT EXISTS (SELECT 1 FROM t) AS found,
       (SELECT count(*) FROM notifications WHERE account_id = $1 AND read_at IS NULL)
       - (SELECT count(*) FROM marked) AS unread
"""

Limit20 = Annotated[int, Query(ge=1, le=100)]


def _notification(row: Any) -> Notification:
    return Notification(
        id=row["id"], account_id=row["account_id"], transaction_id=row["transaction_id"], message=row["message"],
        amount=row["amount"], read=row["read_at"] is not None, created_at=row["created_at"],
    )


async def _insert(conn: Any, body: NotificationCreate) -> None:
    try:
        await conn.execute(N1, uuid.uuid4(), body.account_id, body.transaction_id, body.message, body.amount)
    except asyncpg.ForeignKeyViolationError:
        # The account or the transaction does not exist: a bad request, not a database failure.
        raise ApiError(422, ErrorCode.VALIDATION_ERROR) from None


async def _page(conn: Any, account_id: UUID, limit: int, after: tuple[Any, UUID] | None) -> NotificationPage:
    result = await (conn.fetch(N2_FIRST, account_id, limit + 1) if after is None
                    else conn.fetch(N2_NEXT, account_id, limit + 1, *after))
    unread = result[0]["unread"]  # always one row at least: the count
    rows = [row for row in result if row["id"] is not None]
    next_cursor = None
    if len(rows) > limit:
        last = rows[limit - 1]
        next_cursor = cursor.encode("n2", last["created_at"], last["id"])
    return NotificationPage(items=[_notification(r) for r in rows[:limit]], next_cursor=next_cursor, unread_count=unread)


async def _mark_read(conn: Any, body: MarkReadRequest) -> MarkReadResult:
    row = await conn.fetchrow(N3, body.account_id, body.up_to_id)
    if not row["found"]:
        raise ApiError(422, ErrorCode.VALIDATION_ERROR)
    return MarkReadResult(account_id=body.account_id, unread_count=row["unread"])


def create_app(settings: ServiceSettings, *, pool_factory: PoolFactory = create_writer_pool) -> FastAPI:
    events.set_service(ServiceName.NOTIFICATION.value)
    password = need(settings.writer_password, "WALLET_WRITER_PASSWORD")

    @asynccontextmanager
    async def lifespan(app: FastAPI) -> AsyncIterator[None]:
        app.state.pool = await pool_factory(settings, password)
        events.emit("service.started", port=settings.port)
        try:
            yield
        finally:
            events.emit("service.stopping")
            await app.state.pool.close()

    app = base_app(ServiceName.NOTIFICATION, lifespan)

    async def serve(request: Request, route: str, work: Callable[[Any], Awaitable[T]]) -> T:
        try:
            return await run_on(request.app.state.pool, work)
        except ApiError as error:
            if error.pool is not None:  # a database failure, not a 422
                report_db_failure(error, route=route)
            raise

    @app.post(N1_PATH, status_code=204)
    async def n1(body: NotificationCreate, request: Request) -> Response:
        # 204 for a new row and for a repeat alike.
        await serve(request, "n1", lambda conn: _insert(conn, body))
        return Response(status_code=204)

    @app.get("/api/notifications")
    async def n2(account_id: UUID, request: Request, limit: Limit20 = 20,
                 cursor_: Annotated[str | None, Query(alias="cursor")] = None) -> JSONResponse:
        after = cursor.decode("n2", cursor_) if cursor_ is not None else None
        page = await serve(request, "n2", lambda conn: _page(conn, account_id, limit, after))
        return JSONResponse(status_code=200, content=page.model_dump(mode="json"))

    @app.post("/api/notifications/read")
    async def n3(body: MarkReadRequest, request: Request) -> JSONResponse:
        result = await serve(request, "n3", lambda conn: _mark_read(conn, body))
        return JSONResponse(status_code=200, content=result.model_dump(mode="json"))

    return app
