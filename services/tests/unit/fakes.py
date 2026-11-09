"""Test doubles for the asyncpg pool. Production code never imports this module."""

from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from typing import Any

from wallet_services.settings import ServiceSettings

SETTINGS = ServiceSettings(
    pool_host="db.test", pool_port=6432, port=8000, account_url="http://account.test",
    notification_url="http://notification.test", writer_password="unused",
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


class TaggedConn:
    """Answers each statement by its `/* tag */`; records the transaction each statement ran in."""

    def __init__(self, answers: dict[str, Any] | None = None, *, recovery: list[bool] | None = None,
                 server: str = "10.244.0.12/32", error: BaseException | None = None) -> None:
        self.answers = answers or {}
        self.recovery = list(recovery if recovery is not None else [True])
        self.server = server
        self.error = error
        self.log: list[tuple[str, tuple[Any, ...], tuple[int, bool] | None]] = []
        self.transactions = 0
        self.current: tuple[int, bool] | None = None

    @asynccontextmanager
    async def _tx(self, readonly: bool) -> AsyncIterator[None]:
        self.transactions += 1
        self.current = (self.transactions, readonly)
        try:
            yield
        finally:
            self.current = None

    def transaction(self, *, readonly: bool = False, **_kw: Any) -> Any:
        return self._tx(readonly)

    def _answer(self, query: str, args: tuple[Any, ...]) -> Any:
        tag = query.split("*/", 1)[0].removeprefix("/*").strip()
        self.log.append((tag, args, self.current))
        if tag == "guard":
            in_recovery = self.recovery.pop(0) if len(self.recovery) > 1 else self.recovery[0]
            return (in_recovery, self.server)
        if self.error is not None:
            raise self.error
        answer = self.answers.get(tag)
        return answer(*args) if callable(answer) else answer

    async def fetchrow(self, query: str, *args: Any) -> Any:
        return self._answer(query, args)

    async def fetch(self, query: str, *args: Any) -> Any:
        return self._answer(query, args) or []

    async def fetchval(self, query: str, *args: Any) -> Any:
        return self._answer(query, args)

    async def execute(self, query: str, *args: Any) -> Any:
        return self._answer(query, args)

    def tags(self) -> list[str]:
        return [tag for tag, _, _ in self.log]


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
