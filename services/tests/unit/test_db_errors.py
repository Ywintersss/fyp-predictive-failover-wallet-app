import asyncio

import asyncpg
import pytest
from asyncpg import exceptions as pg
from wallet_contract.errors import ErrorCode

from wallet_services.db import classify_db_error

DB = ErrorCode.DB_UNAVAILABLE
INTERNAL = ErrorCode.INTERNAL_ERROR


def _pg(cls: type[pg.PostgresError], message: str = "boom") -> pg.PostgresError:
    return cls(message)


def _sqlstate(state: str, message: str = "boom") -> pg.PostgresError:
    err = pg.PostgresError(message)
    err.sqlstate = state  # type: ignore[attr-defined]
    return err


@pytest.mark.parametrize(
    "exc",
    [
        TimeoutError(),  # connect timeout or pool acquire timeout
        asyncio.TimeoutError(),
        ConnectionRefusedError(),
        ConnectionResetError(),
        OSError("network unreachable"),
        asyncpg.InterfaceError("cannot call Connection.fetchrow(): connection is closed"),
        _pg(pg.ConnectionDoesNotExistError),  # 08003
        _pg(pg.ProtocolViolationError, "query_wait_timeout"),  # 08P01, how PgBouncer reports it
        _sqlstate("08006"),
        _pg(pg.AdminShutdownError),  # 57P01
        _pg(pg.CrashShutdownError),  # 57P02
        _pg(pg.CannotConnectNowError),  # 57P03
        _pg(pg.QueryCanceledError),  # 57014, the 3 s statement timeout
        _pg(pg.ReadOnlySQLTransactionError),  # 25006, a demoted primary
        _pg(pg.TooManyConnectionsError),  # 53300
        _sqlstate("XX000", "pgbouncer: query_wait_timeout"),  # PgBouncer text with an odd code
    ],
    ids=lambda exc: type(exc).__name__ + ":" + str(getattr(exc, "sqlstate", "")),
)
def test_unavailable_before_commit(exc: BaseException) -> None:
    assert classify_db_error(exc) is DB


@pytest.mark.parametrize(
    "exc",
    [
        _pg(pg.PostgresSyntaxError),
        _pg(pg.UndefinedColumnError),
        _pg(pg.UniqueViolationError),
        asyncpg.InterfaceError("cannot perform operation: another operation is in progress"),
        ValueError("bug"),
        KeyError("bug"),
    ],
    ids=lambda exc: type(exc).__name__,
)
def test_bugs_are_internal(exc: BaseException) -> None:
    assert classify_db_error(exc) is INTERNAL


@pytest.mark.parametrize(
    "exc",
    [ConnectionResetError(), TimeoutError(), _pg(pg.ConnectionDoesNotExistError), _pg(pg.AdminShutdownError), ValueError()],
    ids=lambda exc: type(exc).__name__,
)
def test_any_failure_after_commit_was_sent_is_internal(exc: BaseException) -> None:
    # The transfer may have committed, so "no money moved" (503) could be false (brief 3.3, item 2).
    assert classify_db_error(exc, commit_sent=True) is INTERNAL


def test_status_for_codes() -> None:
    from wallet_services.db import status_for

    assert status_for(DB) == 503
    assert status_for(INTERNAL) == 500
