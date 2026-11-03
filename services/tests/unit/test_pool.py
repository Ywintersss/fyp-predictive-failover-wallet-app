import time

import asyncpg
import pytest
from wallet_contract.errors import ErrorCode

from wallet_services import db
from wallet_services.settings import ServiceSettings

# Nothing listens on port 1, so any connect attempt fails at once.
UNREACHABLE = ServiceSettings(pool_host="127.0.0.1", pool_port=1, port=8000, account_url=None, writer_password="unused")


async def test_pool_starts_without_the_database() -> None:
    started = time.monotonic()
    pool = await db.create_writer_pool(UNREACHABLE)
    try:
        assert time.monotonic() - started < 1
        assert pool.get_size() == 0  # min_size=0: nothing opened, nothing refilled in the background
    finally:
        await pool.close()


async def test_pool_settings_are_explicit() -> None:
    pool = await db.create_writer_pool(UNREACHABLE)
    try:
        kwargs = pool._connect_kwargs  # noqa: SLF001
        assert kwargs["user"] == "wallet_writer"
        assert kwargs["database"] == "wallet_rw"
        assert kwargs["timeout"] == 2
        assert kwargs["statement_cache_size"] == 0
        assert "command_timeout" not in kwargs  # the role's statement_timeout is the only one
        assert "server_settings" not in kwargs  # no session settings through PgBouncer
        assert pool._minsize == 0 and pool._maxsize == 10  # noqa: SLF001
        assert pool._reset is db.no_reset  # noqa: SLF001
    finally:
        await pool.close()


async def test_no_reset_sends_nothing() -> None:
    class Untouchable:
        def __getattr__(self, name: str) -> object:
            raise AssertionError(f"no_reset touched {name}")

    await db.no_reset(Untouchable())  # type: ignore[arg-type]


async def test_acquire_on_a_dead_database_fails_the_request_and_maps_to_503() -> None:
    pool = await db.create_writer_pool(UNREACHABLE)
    try:
        with pytest.raises((OSError, TimeoutError, asyncpg.PostgresError)) as caught:
            async with pool.acquire(timeout=db.ACQUIRE_TIMEOUT_S):
                pass
        assert db.classify_db_error(caught.value) is ErrorCode.DB_UNAVAILABLE
    finally:
        await pool.close()
