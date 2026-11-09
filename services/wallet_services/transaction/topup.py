"""T2: one top-up transaction on the primary (README rules 2 to 4, brief 4.9 item 1, D165).

No Account Service call: the account's existence is checked inside the transaction by its row
lock. The order follows T1: lock the account, then look up the ID, then write. A concurrent
duplicate waits on the lock and then finds the first request's row.
"""

from collections.abc import Mapping
from typing import Any, Final

import asyncpg
from wallet_contract.errors import ErrorCode
from wallet_contract.models.transactions import TopUp, TopUpCreate

from wallet_services.db import db_failure, run_on
from wallet_services.errors import ApiError
from wallet_services.transaction.logic import _CommitFailed, _Repeat, _rollback

_LOCK: Final = "SELECT id, currency, balance FROM accounts WHERE id = $1 FOR UPDATE"
_STORED: Final = """
SELECT id, kind, from_account_id, to_account_id, amount, to_balance_after, created_at
FROM transactions WHERE id = $1
"""
_CREDIT: Final = "UPDATE accounts SET balance = balance + $2, updated_at = now() WHERE id = $1 RETURNING balance, updated_at"
_INSERT: Final = """
INSERT INTO transactions (id, kind, from_account_id, to_account_id, amount, currency, reference,
                          from_balance_after, to_balance_after, created_at)
VALUES ($1, 'topup', NULL, $2, $3, $4, NULL, NULL, $5, now())
RETURNING created_at
"""


def same_topup(stored: Mapping[str, Any], body: TopUpCreate) -> bool:
    """README rule 4: compare validated values; amounts as Decimal."""
    return stored["kind"] == "topup" and stored["to_account_id"] == body.account_id and stored["amount"] == body.amount


def _stored_result(stored: Mapping[str, Any]) -> TopUp:
    # updated_at equals the row's created_at: both are now() of the same transaction (D165).
    return TopUp(
        id=stored["id"], account_id=stored["to_account_id"], amount=stored["amount"],
        balance_after=stored["to_balance_after"], updated_at=stored["created_at"], created_at=stored["created_at"],
    )


async def _locked_topup(conn: asyncpg.Connection, body: TopUpCreate) -> tuple[int, TopUp]:
    tr = conn.transaction()
    await tr.start()
    try:
        account = await conn.fetchrow(_LOCK, body.account_id)
        if account is None:
            raise ApiError(404, ErrorCode.ACCOUNT_NOT_FOUND, phase="query")
        stored = await conn.fetchrow(_STORED, body.id)
        if stored is not None:
            raise _Repeat(stored)
        credit = await conn.fetchrow(_CREDIT, body.account_id, body.amount)
        try:
            inserted = await conn.fetchrow(_INSERT, body.id, body.account_id, body.amount,
                                           account["currency"], credit["balance"])
        except asyncpg.UniqueViolationError as exc:
            # The ID was taken by a row this lock does not cover (another account's transfer or top-up).
            raise _Repeat(None) from exc
    except BaseException:
        await _rollback(tr)  # rejected or failed: nothing is written (README rule 3)
        raise
    try:
        await tr.commit()
    except Exception as exc:
        raise _CommitFailed() from exc
    return 201, TopUp(
        id=body.id, account_id=body.account_id, amount=body.amount, balance_after=credit["balance"],
        updated_at=credit["updated_at"], created_at=inserted["created_at"],
    )


async def _answer_repeat(conn: asyncpg.Connection, repeat: _Repeat, body: TopUpCreate) -> tuple[int, TopUp]:
    stored = repeat.stored if repeat.stored is not None else await conn.fetchrow(_STORED, body.id)
    if stored is None or not same_topup(stored, body):
        raise ApiError(409, ErrorCode.IDEMPOTENCY_CONFLICT, phase="query")
    return 200, _stored_result(stored)


async def run_topup(pool: Any, body: TopUpCreate) -> tuple[int, TopUp]:
    """Raises ApiError for every non-2xx answer, with the phase split of D186."""

    async def work(conn: asyncpg.Connection) -> tuple[int, TopUp]:
        try:
            try:
                return await _locked_topup(conn, body)
            except _Repeat as repeat:
                return await _answer_repeat(conn, repeat, body)
        except _CommitFailed as failed:
            raise db_failure(failed.__cause__ or failed, phase="commit", pool=pool, commit_sent=True) from failed

    return await run_on(pool, work)
