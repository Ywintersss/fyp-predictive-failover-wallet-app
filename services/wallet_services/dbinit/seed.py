"""Seed 1,000 accounts at RM 10,000.00 each (D116, D117, brief B2, item 5)."""

from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from decimal import Decimal
from typing import Final
from uuid import UUID

import asyncpg
from wallet_contract.seed import SEED_ACCOUNT_COUNT, seed_account_id

DEMO_NAMES: Final = ("Aisyah Rahman", "Daniel Tan", "Mei Ling Wong", "Ravi Kumar", "Nur Hana")
SEED_BALANCE: Final = Decimal("10000.0000")
# Fixed, so every rebuild seeds an identical state (brief Section 3.3, item 6).
SEED_EPOCH: Final = datetime(2026, 1, 1, tzinfo=UTC)

_INSERT: Final = """
INSERT INTO accounts (id, owner_name, currency, balance, created_at, updated_at)
SELECT id, owner_name, 'MYR', balance, at, at
FROM unnest($1::uuid[], $2::text[], $3::numeric[], $4::timestamptz[]) AS s (id, owner_name, balance, at)
ON CONFLICT (id) DO NOTHING
"""


@dataclass(frozen=True)
class SeedRows:
    ids: list[UUID]
    owner_names: list[str]
    balances: list[Decimal]
    created_at: list[datetime]

    @property
    def updated_at(self) -> list[datetime]:
        return self.created_at


def owner_name(n: int) -> str:
    return DEMO_NAMES[n - 1] if n <= len(DEMO_NAMES) else f"Seed account {n:04d}"


def build_rows() -> SeedRows:
    numbers = range(1, SEED_ACCOUNT_COUNT + 1)
    return SeedRows(
        ids=[seed_account_id(n) for n in numbers],
        owner_names=[owner_name(n) for n in numbers],
        balances=[SEED_BALANCE] * SEED_ACCOUNT_COUNT,
        created_at=[SEED_EPOCH + timedelta(seconds=n) for n in numbers],
    )


async def seed_accounts(conn: asyncpg.Connection) -> int:
    """Insert missing seed accounts in one statement. Existing rows are never changed. Returns rows inserted."""
    rows = build_rows()
    async with conn.transaction():
        status = await conn.execute(_INSERT, rows.ids, rows.owner_names, rows.balances, rows.created_at)
    # status is "INSERT 0 <n>"
    return int(status.rsplit(" ", 1)[1])
