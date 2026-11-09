"""The writer pool and the one mapping from database exceptions to error codes (brief C1, items 1 and 5).

No pre-ping, no background refill (min_size=0), no retries: a dead connection fails
the request that uses it (D113, brief rules 2 to 4).
"""

from collections.abc import Awaitable, Callable
from typing import Any, Final, TypeVar

import asyncpg
from wallet_contract.errors import ErrorCode

from wallet_services.errors import ApiError
from wallet_services.metrics import DB_ERRORS
from wallet_services.settings import POOL_DB_RO, POOL_DB_RW, READER_ROLE, WRITER_ROLE, ServiceSettings

CONNECT_TIMEOUT_S: Final = 2
ACQUIRE_TIMEOUT_S: Final = 2
POOL_MAX_SIZE: Final = 10

# SQLSTATEs that mean "the database is not usable right now", not "the code is wrong".
_UNAVAILABLE_SQLSTATES: Final = frozenset({"57P01", "57P02", "57P03", "57014", "25006", "53300"})
# PgBouncer reports its own failures (query_wait_timeout and friends) as ErrorResponses.
_PGBOUNCER_MARKERS: Final = ("query_wait_timeout", "pgbouncer")


async def no_reset(_conn: asyncpg.Connection) -> None:
    """Pool reset that sends nothing.

    asyncpg's default reset sends `SELECT pg_advisory_unlock_all(); CLOSE ALL; UNLISTEN *;
    RESET ALL;` on every release: through PgBouncer in transaction mode that is a second
    server round trip per request, for session state these services never set. asyncpg
    still rolls back an open transaction before calling this (brief Section 3.3, item 1).
    """


async def _create_pool(settings: ServiceSettings, *, user: str, database: str, password: str) -> asyncpg.Pool:
    """Opens no connection at start-up. `password` is a plain str, so None never reaches asyncpg."""
    return await asyncpg.create_pool(
        host=settings.pool_host,
        port=settings.pool_port,
        user=user,
        database=database,
        password=password,
        min_size=0,
        max_size=POOL_MAX_SIZE,
        timeout=CONNECT_TIMEOUT_S,
        statement_cache_size=0,
        reset=no_reset,
    )


async def create_writer_pool(settings: ServiceSettings, password: str) -> asyncpg.Pool:
    """The `wallet_writer` pool on PgBouncer's `wallet_rw`: the primary."""
    return await _create_pool(settings, user=WRITER_ROLE, database=POOL_DB_RW, password=password)


async def create_reader_pool(settings: ServiceSettings, password: str) -> asyncpg.Pool:
    """The `wallet_reader` pool on PgBouncer's `wallet_ro`: a replica (D114). Same settings as the writer pool."""
    return await _create_pool(settings, user=READER_ROLE, database=POOL_DB_RO, password=password)


def classify_db_error(exc: BaseException, *, commit_sent: bool = False) -> ErrorCode:
    """DB_UNAVAILABLE for an unusable database before COMMIT was sent; INTERNAL_ERROR otherwise."""
    if commit_sent:
        # Critical: the transfer may have committed, so "no money moved" (503) could be false.
        return ErrorCode.INTERNAL_ERROR
    if isinstance(exc, (TimeoutError, OSError)):
        return ErrorCode.DB_UNAVAILABLE
    if isinstance(exc, asyncpg.InterfaceError) and "closed" in str(exc).lower():
        return ErrorCode.DB_UNAVAILABLE
    sqlstate = getattr(exc, "sqlstate", None)
    if isinstance(sqlstate, str) and (sqlstate.startswith("08") or sqlstate in _UNAVAILABLE_SQLSTATES):
        return ErrorCode.DB_UNAVAILABLE
    if isinstance(exc, asyncpg.PostgresError) and any(m in str(exc).lower() for m in _PGBOUNCER_MARKERS):
        return ErrorCode.DB_UNAVAILABLE
    return ErrorCode.INTERNAL_ERROR


def status_for(code: ErrorCode) -> int:
    return 503 if code is ErrorCode.DB_UNAVAILABLE else 500


# ---- failure phases and pool sizes (D186, brief 4.4) ------------------------------------------

T = TypeVar("T")
POOL_KEYS: Final = ("pool_size", "pool_idle", "pool_max")


def pool_sizes(pool: Any) -> dict[str, int | None]:
    """The pool's size, idle and max at this moment. Never raises: a failure here must not hide the real one."""
    try:
        return {"pool_size": pool.get_size(), "pool_idle": pool.get_idle_size(), "pool_max": pool.get_max_size()}
    except Exception:  # noqa: BLE001
        return dict.fromkeys(POOL_KEYS)


def db_failure(exc: BaseException, *, phase: str, pool: Any, commit_sent: bool = False) -> ApiError:
    """Count a database failure and turn it into the ApiError that answers it, with the sizes read now."""
    code = classify_db_error(exc, commit_sent=commit_sent)
    DB_ERRORS.labels(code=code.value).inc()
    return ApiError(status_for(code), code, phase=phase, cause=exc, pool=pool_sizes(pool))


def failure_attrs(error: ApiError) -> dict[str, object]:
    """The attributes every failure event carries. The pool keys are null when the pool was not involved."""
    cause = error.cause
    return {
        "code": error.code.value,
        "phase": error.phase,
        "exception": type(cause).__name__ if cause else None,
        "sqlstate": getattr(cause, "sqlstate", None),
        **(error.pool or dict.fromkeys(POOL_KEYS)),
    }


async def run_on(pool: Any, work: Callable[[Any], Awaitable[T]]) -> T:
    """Acquire, run `work` on the connection, release on every path.

    `acquire` covers both the wait for a free slot and opening a new connection, since asyncpg
    connects inside acquire(); the pool sizes tell the two apart. Anything `work` raises other
    than an ApiError is a `query` failure. Critical: a connection leaked on an error path fills
    the pool and turns later failures into false `acquire` failures.
    """
    try:
        conn = await pool.acquire(timeout=ACQUIRE_TIMEOUT_S)
    except Exception as exc:
        raise db_failure(exc, phase="acquire", pool=pool) from exc
    try:
        return await work(conn)
    except ApiError:
        raise
    except Exception as exc:
        # Sizes are read here, while this request still holds its connection.
        raise db_failure(exc, phase="query", pool=pool) from exc
    finally:
        await pool.release(conn)
