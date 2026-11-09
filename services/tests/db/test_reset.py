"""db-reset against the dev cluster (brief 5.2, item 2). Takes ACCESS EXCLUSIVE locks: nothing else may use the cluster."""

import uuid
from typing import Any

import asyncpg
import pytest
from wallet_contract.seed import seed_account_id

from tests.db.helpers import connect_init, connect_pool, run_db_init, run_db_reset
from wallet_services.dbinit import seed

pytestmark = pytest.mark.db

TWO = {"WALLET_RESET_REPLICAS": "2"}

# The seed rows _dirty() changes: 10 sends, 11 receives, 12 gets a new name. The A1-style
# account it creates is deleted by the reset, not restored, so it is not in this set.
SENDER, RECEIVER, EDITED = seed_account_id(10), seed_account_id(11), seed_account_id(12)
DIRTIED_SEEDS = frozenset({SENDER, RECEIVER, EDITED})

# Every column of every account, in one text digest. Compared within one session, so TimeZone is the same.
_TABLE_DIGEST = """
SELECT md5(string_agg(row(id, owner_name, currency, balance, created_at, updated_at)::text, ',' ORDER BY id))
FROM accounts
"""
_SEED_DIGEST = """
SELECT md5(string_agg(row(id, owner_name, 'MYR'::char(3), balance::numeric(19,4), at, at)::text, ',' ORDER BY id))
FROM unnest($1::uuid[], $2::text[], $3::numeric[], $4::timestamptz[]) AS s (id, owner_name, balance, at)
"""


def _event(lines: list[dict[str, Any]], event_type: str) -> dict[str, Any]:
    found = [line for line in lines if line["event_type"] == event_type]
    assert len(found) == 1, lines
    print(f"\n{event_type}: {found[0]}")
    return found[0]["attrs"]


async def _digests(conn: asyncpg.Connection) -> tuple[str, str]:
    rows = seed.build_rows()
    return (
        await conn.fetchval(_TABLE_DIGEST),
        await conn.fetchval(_SEED_DIGEST, rows.ids, rows.owner_names, rows.balances, rows.created_at),
    )


async def _dirty() -> None:
    """Transfers, a top-up, one A1-style account, a notification and one edited seed name."""
    sender, receiver, edited = SENDER, RECEIVER, EDITED
    created, transfer, topup = uuid.uuid4(), uuid.uuid4(), uuid.uuid4()
    conn = await connect_init("wallet_owner", "WALLET_OWNER_PASSWORD", "wallet")
    try:
        async with conn.transaction():
            await conn.execute("INSERT INTO accounts (id, owner_name, balance) VALUES ($1, 'Reset test', 0)", created)
            await conn.execute("UPDATE accounts SET balance = balance - 5, updated_at = now() WHERE id = $1", sender)
            await conn.execute("UPDATE accounts SET balance = balance + 5, updated_at = now() WHERE id = $1", receiver)
            await conn.execute(
                """INSERT INTO transactions (id, kind, from_account_id, to_account_id, amount, from_balance_after, to_balance_after)
                   VALUES ($1, 'transfer', $2, $3, 5, 9995, 10005)""", transfer, sender, receiver,
            )
            await conn.execute("UPDATE accounts SET balance = 7, updated_at = now() WHERE id = $1", created)
            await conn.execute(
                "INSERT INTO transactions (id, kind, to_account_id, amount, to_balance_after) VALUES ($1, 'topup', $2, 7, 7)",
                topup, created,
            )
            await conn.execute(
                "INSERT INTO notifications (id, account_id, transaction_id, message, amount) VALUES ($1, $2, $3, 'Received RM 5.00', 5)",
                uuid.uuid4(), receiver, transfer,
            )
            await conn.execute("UPDATE accounts SET owner_name = 'Edited name' WHERE id = $1", edited)
    finally:
        await conn.close()


async def test_reset_restores_the_fresh_seed_on_the_primary_and_a_replica() -> None:
    assert run_db_init()[0] == 0
    await _dirty()
    code, lines, _ = run_db_reset(**TWO)
    assert code == 0
    attrs = _event(lines, "reset.completed")
    assert attrs["transactions_removed"] >= 2 and attrs["notifications_removed"] >= 1
    # A lower bound: leftovers from other database tests (the T1 tests) restore more rows.
    assert attrs["accounts_deleted"] >= 1 and attrs["accounts_restored"] >= len(DIRTIED_SEEDS)
    assert (attrs["replicas_expected"], attrs["replicas_caught_up"]) == (2, 2)

    primary = await connect_init("wallet_owner", "WALLET_OWNER_PASSWORD", "wallet")
    try:
        table, fresh = await _digests(primary)
        assert table == fresh
        assert await primary.fetchval("SELECT count(*) FROM transactions") == 0
        assert await primary.fetchval("SELECT count(*) FROM notifications") == 0
    finally:
        await primary.close()
    # The reset waited for both replicas, so whichever one PgBouncer picks has replayed it.
    replica = await connect_pool("wallet_reader", "WALLET_READER_PASSWORD", "wallet_ro")
    try:
        assert await replica.fetchval("SELECT pg_is_in_recovery()") is True
        table, fresh = await _digests(replica)
        assert table == fresh
    finally:
        await replica.close()


async def test_a_second_reset_reports_zeros() -> None:
    assert run_db_init()[0] == 0
    assert run_db_reset(**TWO)[0] == 0
    code, lines, _ = run_db_reset(**TWO)
    assert code == 0
    attrs = _event(lines, "reset.completed")
    removed = ("transactions_removed", "notifications_removed", "accounts_deleted", "accounts_restored")
    assert {key: attrs[key] for key in removed} == dict.fromkeys(removed, 0)


async def test_three_expected_replicas_fail_at_the_replica_step() -> None:
    # The cluster has two replicas, so expecting three proves the count rule without stopping one.
    assert run_db_init()[0] == 0
    code, lines, elapsed = run_db_reset(WALLET_RESET_REPLICAS="3", WALLET_RESET_TIMEOUT_S="5")
    assert code == 1
    attrs = _event(lines, "reset.failed")
    assert (attrs["step"], attrs["replicas_expected"], attrs["replicas_caught_up"]) == ("replicas", 3, 2)
    assert 5 <= elapsed < 15
