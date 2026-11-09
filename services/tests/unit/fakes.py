"""Test doubles for the asyncpg pool. Production code never imports this module."""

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
    """asyncpg's pool protocol as the services use it: `await acquire(timeout=)`, `release()`, and the size readers.

    `idle` drops by one per held connection and rises again on release, so a test can see whether
    the sizes were read before or after the release.
    """

    def __init__(self, conn: Any = None, *, acquire_error: BaseException | None = None,
                 size: int = 1, idle: int = 1, max_size: int = 10) -> None:
        self.conn = conn if conn is not None else FakeConn()
        self.acquire_error = acquire_error
        self.acquire_timeouts: list[float | None] = []
        self.size, self.idle, self.max_size = size, idle, max_size
        self.held = 0
        self.released = 0
        self.closed = False

    async def acquire(self, *, timeout: float | None = None) -> Any:
        self.acquire_timeouts.append(timeout)
        if self.acquire_error is not None:
            raise self.acquire_error
        self.held += 1
        self.idle = max(self.idle - 1, 0)
        return self.conn

    async def release(self, conn: Any) -> None:
        assert conn is self.conn
        self.held -= 1
        self.released += 1
        self.idle += 1

    def get_size(self) -> int:
        return self.size

    def get_idle_size(self) -> int:
        return self.idle

    def get_max_size(self) -> int:
        return self.max_size

    async def close(self) -> None:
        self.closed = True


def factory(pool: FakePool) -> Any:
    async def make(_settings: ServiceSettings, _password: str) -> FakePool:
        return pool

    return make
