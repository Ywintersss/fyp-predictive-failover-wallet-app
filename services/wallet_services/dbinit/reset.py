"""`wallet-services db-reset`: back to the fresh seed between runs, then wait for the replicas (D118, D190).

Connects through HAProxy's write port, as db-init does. Never migrates: it refuses a
schema with pending migrations. Takes ACCESS EXCLUSIVE locks, so it must not run while
the Load Generator or any other check uses the cluster.
"""

import asyncio
import time
from collections.abc import Awaitable, Callable
from typing import Any, Final

import asyncpg

from wallet_services.dbinit import migrate, seed
from wallet_services.events import emit
from wallet_services.settings import DATABASE, OWNER_ROLE, SUPERUSER, ResetSettings

CONNECT_TIMEOUT_S: Final = 2
POLL_INTERVAL_S: Final = 0.25

_COUNT_TRANSACTIONS: Final = "SELECT count(*) FROM transactions"
_COUNT_NOTIFICATIONS: Final = "SELECT count(*) FROM notifications"
# One statement: notifications references transactions, so neither can be truncated alone.
_TRUNCATE: Final = "TRUNCATE notifications, transactions"
_DELETE_NON_SEED: Final = "DELETE FROM accounts WHERE id <> ALL($1::uuid[])"
# The IS DISTINCT FROM guard makes a no-op reset write nothing and report zero.
_RESTORE_SEED: Final = """
INSERT INTO accounts (id, owner_name, currency, balance, created_at, updated_at)
SELECT id, owner_name, 'MYR', balance, at, at
FROM unnest($1::uuid[], $2::text[], $3::numeric[], $4::timestamptz[]) AS s (id, owner_name, balance, at)
ON CONFLICT (id) DO UPDATE SET owner_name = EXCLUDED.owner_name, currency = EXCLUDED.currency,
  balance = EXCLUDED.balance, created_at = EXCLUDED.created_at, updated_at = EXCLUDED.updated_at
WHERE (accounts.owner_name, accounts.currency, accounts.balance, accounts.created_at, accounts.updated_at)
  IS DISTINCT FROM (EXCLUDED.owner_name, EXCLUDED.currency, EXCLUDED.balance, EXCLUDED.created_at, EXCLUDED.updated_at)
"""
# Both forms from one call: the int goes back as $1::pg_lsn, the text goes in the event.
_TARGET_LSN: Final = "SELECT l AS lsn, l::text AS lsn_text FROM pg_current_wal_lsn() AS l"
# Critical: a stopped replica is absent from this view, so the caller compares with the expected count.
_REPLICA_POLL: Final = """
SELECT count(*) FILTER (WHERE state = 'streaming' AND replay_lsn IS NOT NULL AND replay_lsn >= $1::pg_lsn) AS caught_up,
       count(*) AS seen
FROM pg_stat_replication
"""

Connect = Callable[[ResetSettings, str, str, str], Awaitable[Any]]
Clock = Callable[[], float]
Sleep = Callable[[float], Awaitable[None]]


class ResetError(Exception):
    """db-reset refused to continue (a replica on the init port, or a schema with pending migrations)."""


class ReplicaWaitTimeout(Exception):
    """Fewer replicas than expected replayed past the target before the timeout."""

    def __init__(self, caught_up: int, seen: int) -> None:
        super().__init__(f"{caught_up} of the expected replicas caught up ({seen} seen)")
        self.caught_up = caught_up
        self.seen = seen


async def _connect(settings: ResetSettings, user: str, password: str, database: str) -> asyncpg.Connection:
    return await asyncpg.connect(
        host=settings.host,
        port=settings.port,
        user=user,
        password=password,
        database=database,
        timeout=CONNECT_TIMEOUT_S,
        statement_cache_size=0,
    )


def _status_count(status: str) -> int:
    """The row count at the end of a command tag, for example "DELETE 3" or "INSERT 0 501"."""
    return int(status.rsplit(" ", 1)[1])


async def check_schema(conn: asyncpg.Connection) -> None:
    """Refuse unless every packaged migration is applied. Raises MigrationError for an edited one."""
    if await conn.fetchval("SELECT to_regclass('public.schema_migrations')") is None:
        raise ResetError("the wallet database has no schema_migrations table; run db-init first")
    if migrate.plan(migrate.load_files(), await migrate.recorded(conn)):
        raise ResetError("the wallet database has pending migrations; run db-init first")


async def reset_data(conn: asyncpg.Connection) -> dict[str, int]:
    """One transaction as wallet_owner: empty the history, drop non-seed accounts, restore the seed rows."""
    rows = seed.build_rows()
    async with conn.transaction():
        transactions = await conn.fetchval(_COUNT_TRANSACTIONS)
        notifications = await conn.fetchval(_COUNT_NOTIFICATIONS)
        await conn.execute(_TRUNCATE)
        deleted = await conn.execute(_DELETE_NON_SEED, rows.ids)
        restored = await conn.execute(_RESTORE_SEED, rows.ids, rows.owner_names, rows.balances, rows.created_at)
    return {
        "transactions_removed": transactions,
        "notifications_removed": notifications,
        "accounts_deleted": _status_count(deleted),
        "accounts_restored": _status_count(restored),
    }


async def wait_for_replicas(
    conn: asyncpg.Connection, *, expected: int, timeout_s: float, clock: Clock = time.monotonic, sleep: Sleep = asyncio.sleep
) -> dict[str, Any]:
    """Poll the primary every 0.25 s until `expected` replicas have replayed past its current WAL position."""
    target = await conn.fetchrow(_TARGET_LSN)
    started = clock()
    while True:
        row = await conn.fetchrow(_REPLICA_POLL, target["lsn"])
        caught_up, seen = row["caught_up"], row["seen"]
        elapsed = clock() - started
        if caught_up >= expected:
            return {
                "target_lsn": target["lsn_text"],
                "replicas_caught_up": caught_up,
                "replicas_seen": seen,
                "wait_ms": round(elapsed * 1000),
            }
        if elapsed >= timeout_s:
            raise ReplicaWaitTimeout(caught_up, seen)
        await sleep(min(POLL_INTERVAL_S, timeout_s - elapsed))


async def run(
    settings: ResetSettings, *, connect: Connect = _connect, clock: Clock = time.monotonic, sleep: Sleep = asyncio.sleep
) -> dict[str, Any]:
    """Run every step in order. Emits reset.completed, or reset.failed with the step, and re-raises."""
    step = "connect_superuser"
    try:
        superuser = await connect(settings, SUPERUSER, settings.superuser_password, "postgres")
        try:
            step = "check_primary"
            if await superuser.fetchval("SELECT pg_is_in_recovery()"):
                raise ResetError("the init port reaches a replica, not the write port")
            step = "check_schema"
            owner = await connect(settings, OWNER_ROLE, settings.owner_password, DATABASE)
            try:
                await check_schema(owner)
                step = "reset"
                counts = await reset_data(owner)
            finally:
                await owner.close()
            step = "replicas"
            waited = await wait_for_replicas(
                superuser, expected=settings.replicas, timeout_s=settings.timeout_s, clock=clock, sleep=sleep
            )
        finally:
            await superuser.close()
    except Exception as exc:
        # Only the step, the class and the SQLSTATE: messages can echo connection details.
        attrs: dict[str, Any] = {"step": step, "exception": type(exc).__name__, "sqlstate": getattr(exc, "sqlstate", None)}
        if isinstance(exc, ReplicaWaitTimeout):
            attrs.update(replicas_expected=settings.replicas, replicas_caught_up=exc.caught_up, replicas_seen=exc.seen)
        emit("reset.failed", **attrs)
        raise
    result = {**counts, "replicas_expected": settings.replicas, **waited}
    emit("reset.completed", **result)
    return result
