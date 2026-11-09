"""Test doubles for the asyncpg pool. Production code never imports this module."""

from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from typing import Any

from wallet_services.settings import ServiceSettings

SETTINGS = ServiceSettings(
    pool_host="db.test", pool_port=6432, port=8000, account_url="http://account.test", writer_password="unused"
)


class FakeConn:
    def __init__(self, *, row: dict[str, Any] | None = None, value: Any = None, error: BaseException | None = None) -> None:
        self.row = row
        self.value = value
        self.error = error
        self.queries: list[str] = []

    async def fetchrow(self, query: str, *args: Any) -> dict[str, Any] | None:
        self.queries.append(query)
        if self.error is not None:
            raise self.error
        return self.row

    async def fetchval(self, query: str, *args: Any) -> Any:
        self.queries.append(query)
        if self.error is not None:
            raise self.error
        return self.value


class FakePool:
    def __init__(self, conn: FakeConn | None = None, *, acquire_error: BaseException | None = None) -> None:
        self.conn = conn or FakeConn()
        self.acquire_error = acquire_error
        self.acquire_timeouts: list[float | None] = []
        self.closed = False

    @asynccontextmanager
    async def _acquire(self) -> AsyncIterator[FakeConn]:
        if self.acquire_error is not None:
            raise self.acquire_error
        yield self.conn

    def acquire(self, *, timeout: float | None = None) -> Any:
        self.acquire_timeouts.append(timeout)
        return self._acquire()

    async def close(self) -> None:
        self.closed = True


def factory(pool: FakePool) -> Any:
    async def make(_settings: ServiceSettings, _password: str) -> FakePool:
        return pool

    return make
