import asyncio
from decimal import Decimal

import pytest
from wallet_contract.seed import seed_account_id

from tests.db.helpers import connect_init, connect_pool, run_db_init, snapshot

pytestmark = pytest.mark.db

COUNTS = ("roles_created", "passwords_set", "settings_changed", "database_created", "migrations_applied", "accounts_inserted")
DEMO_NAMES = ["Aisyah Rahman", "Daniel Tan", "Mei Ling Wong", "Ravi Kumar", "Nur Hana"]


def _completed(lines: list[dict]) -> dict:
    found = [line for line in lines if line["event_type"] == "init.completed"]
    assert len(found) == 1, lines
    return found[0]["attrs"]


async def test_second_run_changes_nothing() -> None:
    code, lines = run_db_init()
    assert code == 0
    _completed(lines)
    before = await snapshot()
    code, lines = run_db_init()
    assert code == 0
    assert {key: _completed(lines)[key] for key in COUNTS} == dict.fromkeys(COUNTS, 0)
    assert await snapshot() == before


async def test_writer_logs_in_through_pgbouncer_to_the_primary() -> None:
    assert run_db_init()[0] == 0
    conn = await connect_pool("wallet_writer", "WALLET_WRITER_PASSWORD", "wallet_rw")
    try:
        assert await conn.fetchval("SHOW statement_timeout") == "3s"
        assert await conn.fetchval("SELECT pg_is_in_recovery()") is False
    finally:
        await conn.close()


async def test_reader_logs_in_through_pgbouncer_to_a_replica() -> None:
    assert run_db_init()[0] == 0
    conn = await connect_pool("wallet_reader", "WALLET_READER_PASSWORD", "wallet_ro")
    try:
        assert await conn.fetchval("SHOW statement_timeout") == "3s"
        assert await conn.fetchval("SELECT pg_is_in_recovery()") is True
    finally:
        await conn.close()


async def test_seed_content() -> None:
    assert run_db_init()[0] == 0
    conn = await connect_init("wallet_owner", "WALLET_OWNER_PASSWORD", "wallet")
    try:
        assert await conn.fetchval("SELECT count(*) FROM accounts") >= 1000
        first_five = await conn.fetch("SELECT owner_name FROM accounts ORDER BY created_at, id LIMIT 5")
        assert [row["owner_name"] for row in first_five] == DEMO_NAMES
        row = await conn.fetchrow("SELECT owner_name, balance, currency FROM accounts WHERE id = $1", seed_account_id(1))
        assert row is not None
        assert row["owner_name"] == "Aisyah Rahman"
        assert row["currency"] == "MYR"
        sixth = await conn.fetchval("SELECT owner_name FROM accounts WHERE id = $1", seed_account_id(6))
        assert sixth == "Seed account 0006"
        seeded = await conn.fetchval(
            "SELECT count(*) FROM accounts WHERE id = ANY($1::uuid[])", [seed_account_id(n) for n in range(1, 1001)]
        )
        assert seeded == 1000
    finally:
        await conn.close()
    assert isinstance(row["balance"], Decimal)


async def test_seed_balance_on_an_untouched_account() -> None:
    # Account 1000 is never used by the transfer tests, so its seed balance is intact.
    assert run_db_init()[0] == 0
    conn = await connect_init("wallet_owner", "WALLET_OWNER_PASSWORD", "wallet")
    try:
        balance = await conn.fetchval("SELECT balance::text FROM accounts WHERE id = $1", seed_account_id(1000))
    finally:
        await conn.close()
    assert balance == "10000.0000"


async def test_record_event_loop() -> None:
    loop = type(asyncio.get_running_loop()).__name__
    print(f"\nevent loop: {loop}")
    assert loop in {"ProactorEventLoop", "_UnixSelectorEventLoop"}


async def test_migration_002_table_grants_and_indexes() -> None:
    assert run_db_init()[0] == 0
    conn = await connect_init("wallet_owner", "WALLET_OWNER_PASSWORD", "wallet")
    try:
        versions = await conn.fetch("SELECT version, name FROM schema_migrations ORDER BY version")
        assert [(r["version"], r["name"]) for r in versions] == [(1, "core"), (2, "notifications_and_indexes")]
        grants = await conn.fetch(
            """SELECT grantee, string_agg(privilege_type, ',' ORDER BY privilege_type) AS privs
               FROM information_schema.role_table_grants
               WHERE table_name = 'notifications' AND grantee IN ('wallet_writer', 'wallet_reader')
               GROUP BY grantee ORDER BY grantee"""
        )
        assert [(r["grantee"], r["privs"]) for r in grants] == [
            ("wallet_reader", "SELECT"), ("wallet_writer", "INSERT,SELECT,UPDATE"),
        ]
        indexes = {r["indexname"] for r in await conn.fetch("SELECT indexname FROM pg_indexes WHERE schemaname = 'public'")}
        assert {
            "accounts_created_at_id_idx", "transactions_from_created_idx", "transactions_to_created_idx",
            "notifications_account_created_idx", "notifications_transaction_id_account_id_key",
        } <= indexes
    finally:
        await conn.close()
