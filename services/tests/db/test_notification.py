"""Notification SQL against real rows on the primary, inside a transaction that is rolled back (brief 4.7)."""

import uuid
from collections.abc import AsyncIterator
from datetime import UTC, datetime
from decimal import Decimal

import asyncpg
import pytest
from wallet_contract.models.internal import NotificationCreate
from wallet_contract.models.notifications import MarkReadRequest
from wallet_contract.seed import seed_account_id

from tests.db.helpers import connect_init
from wallet_services import cursor
from wallet_services.errors import ApiError
from wallet_services.notification import app as n

pytestmark = pytest.mark.db

ME, YOU = seed_account_id(980), seed_account_id(981)
AT = datetime(2026, 11, 9, 6, 0, tzinfo=UTC)


@pytest.fixture
async def conn() -> AsyncIterator[tuple[asyncpg.Connection, list[uuid.UUID]]]:
    """Three transfers to ME, one minute apart, and their notifications, all rolled back afterwards."""
    connection = await connect_init("wallet_owner", "WALLET_OWNER_PASSWORD", "wallet")
    tr = connection.transaction()
    await tr.start()
    tx_ids = [uuid.uuid4() for _ in range(3)]
    try:
        for minute, tx_id in enumerate(tx_ids):
            await connection.execute(
                """INSERT INTO transactions (id, kind, from_account_id, to_account_id, amount,
                                             from_balance_after, to_balance_after, created_at)
                   VALUES ($1, 'transfer', $2, $3, 1, 1, 1, $4::timestamptz + make_interval(mins => $5))""",
                tx_id, YOU, ME, AT, minute,
            )
        yield connection, tx_ids
    finally:
        await tr.rollback()
        await connection.close()


def _create(tx_id: uuid.UUID, message: str = "Received RM 1.00") -> NotificationCreate:
    return NotificationCreate(transaction_id=tx_id, account_id=ME, message=message, amount=Decimal("1.00"))


async def _notify_all(c: asyncpg.Connection, tx_ids: list[uuid.UUID]) -> list[uuid.UUID]:
    for minute, tx_id in enumerate(tx_ids):
        await n._insert(c, _create(tx_id))  # noqa: SLF001
        # now() is the transaction start, so space the rows out by hand for a stable order.
        await c.execute("UPDATE notifications SET created_at = $2::timestamptz + make_interval(mins => $3) "
                        "WHERE transaction_id = $1", tx_id, AT, minute)
    rows = await c.fetch("SELECT id FROM notifications WHERE account_id = $1 ORDER BY created_at, id", ME)
    return [r["id"] for r in rows]


async def test_n1_is_idempotent_and_keeps_the_first_row(conn: tuple[asyncpg.Connection, list[uuid.UUID]]) -> None:
    c, tx_ids = conn
    await n._insert(c, _create(tx_ids[0], "first"))  # noqa: SLF001
    await n._insert(c, _create(tx_ids[0], "second"))  # noqa: SLF001
    rows = await c.fetch("SELECT message, currency, read_at FROM notifications WHERE transaction_id = $1", tx_ids[0])
    assert [(r["message"], r["currency"], r["read_at"]) for r in rows] == [("first", "MYR", None)]


async def test_n1_unknown_transaction_is_422(conn: tuple[asyncpg.Connection, list[uuid.UUID]]) -> None:
    c, _ = conn
    with pytest.raises(ApiError) as caught:
        async with c.transaction():  # a savepoint: the error rolls it back and the outer transaction survives
            await n._insert(c, _create(uuid.uuid4()))  # noqa: SLF001
    assert caught.value.status == 422


async def test_n2_pages_newest_first_with_the_unread_count(conn: tuple[asyncpg.Connection, list[uuid.UUID]]) -> None:
    c, tx_ids = conn
    ids = await _notify_all(c, tx_ids)
    first = await n._page(c, ME, 2, None)  # noqa: SLF001
    assert [i.id for i in first.items] == [ids[2], ids[1]] and first.unread_count == 3
    rest = await n._page(c, ME, 2, cursor.decode("n2", first.next_cursor))  # type: ignore[arg-type]  # noqa: SLF001
    assert [i.id for i in rest.items] == [ids[0]] and rest.next_cursor is None


async def test_n3_marks_at_or_before_and_counts_what_is_left(conn: tuple[asyncpg.Connection, list[uuid.UUID]]) -> None:
    c, tx_ids = conn
    ids = await _notify_all(c, tx_ids)
    result = await n._mark_read(c, MarkReadRequest(account_id=ME, up_to_id=ids[1]))  # noqa: SLF001
    assert result.unread_count == 1  # the newest stays unread
    page = await n._page(c, ME, 20, None)  # noqa: SLF001
    assert [(i.id, i.read) for i in page.items] == [(ids[2], False), (ids[1], True), (ids[0], True)]
    assert page.unread_count == 1
    again = await n._mark_read(c, MarkReadRequest(account_id=ME, up_to_id=ids[2]))  # noqa: SLF001
    assert again.unread_count == 0


async def test_n3_another_accounts_notification_is_422(conn: tuple[asyncpg.Connection, list[uuid.UUID]]) -> None:
    c, tx_ids = conn
    ids = await _notify_all(c, tx_ids)
    with pytest.raises(ApiError) as caught:
        await n._mark_read(c, MarkReadRequest(account_id=YOU, up_to_id=ids[0]))  # noqa: SLF001
    assert caught.value.status == 422


async def test_n2_empty_page_still_returns_the_count(conn: tuple[asyncpg.Connection, list[uuid.UUID]]) -> None:
    c, _ = conn
    page = await n._page(c, uuid.uuid4(), 20, None)  # noqa: SLF001
    assert (page.items, page.unread_count, page.next_cursor) == ([], 0, None)
