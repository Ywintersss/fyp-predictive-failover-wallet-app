"""T1: the existence check and the transfer transaction (brief C3, D3, D23, D26, D119)."""

import asyncio
from collections.abc import Mapping
from typing import Any, Final
from uuid import UUID

import asyncpg
import httpx2
from pydantic import ValidationError
from wallet_contract.errors import ErrorCode
from wallet_contract.models.accounts import Account
from wallet_contract.models.transactions import Transfer, TransferCreate

from wallet_services.context import forward_headers
from wallet_services.db import ACQUIRE_TIMEOUT_S, classify_db_error, status_for
from wallet_services.errors import ApiError
from wallet_services.events import emit
from wallet_services.metrics import DB_ERRORS, UPSTREAM_ERRORS

_LOCK: Final = "SELECT id, currency, balance FROM accounts WHERE id = $1 FOR UPDATE"
_STORED: Final = """
SELECT id, kind, from_account_id, to_account_id, amount, reference, from_balance_after, created_at
FROM transactions WHERE id = $1
"""
_DEBIT: Final = "UPDATE accounts SET balance = balance - $2, updated_at = now() WHERE id = $1 RETURNING balance, updated_at"
_CREDIT: Final = "UPDATE accounts SET balance = balance + $2, updated_at = now() WHERE id = $1 RETURNING balance"
_INSERT: Final = """
INSERT INTO transactions
  (id, kind, from_account_id, to_account_id, amount, currency, reference, from_balance_after, to_balance_after, created_at)
VALUES ($1, 'transfer', $2, $3, $4, $5, $6, $7, $8, now())
RETURNING created_at
"""

_OK: Final = "ok"
_NOT_FOUND: Final = "not_found"


# ---- pure helpers -------------------------------------------------------------------------


def lock_order(first: UUID, second: UUID) -> tuple[UUID, UUID]:
    """Lower UUID first (D119). UUID ordering is byte order, the same as PostgreSQL's uuid ordering."""
    return (first, second) if first < second else (second, first)


def same_transfer(stored: Mapping[str, Any], body: TransferCreate) -> bool:
    """D23: compare validated values. Amounts compare as Decimal; an omitted reference is null."""
    return (
        stored["kind"] == "transfer"
        and stored["from_account_id"] == body.from_account_id
        and stored["to_account_id"] == body.to_account_id
        and stored["amount"] == body.amount
        and stored["reference"] == body.reference
    )


def _stored_result(stored: Mapping[str, Any]) -> Transfer:
    # The sender's updated_at equals the row's created_at: both are now() of the same transaction.
    return Transfer(
        id=stored["id"],
        from_account_id=stored["from_account_id"],
        to_account_id=stored["to_account_id"],
        amount=stored["amount"],
        reference=stored["reference"],
        from_balance_after=stored["from_balance_after"],
        updated_at=stored["created_at"],
        created_at=stored["created_at"],
    )


# ---- existence check (Section 3.2, item 4) -------------------------------------------------


async def _check_one(client: httpx2.AsyncClient, account_id: UUID) -> str:
    try:
        response = await client.get(f"/api/accounts/{account_id}", headers=forward_headers())
    except httpx2.TimeoutException as exc:
        return _upstream_failed("timeout", exc)
    except httpx2.ConnectError as exc:
        return _upstream_failed("connect", exc)
    except httpx2.TransportError as exc:
        return _upstream_failed("transport", exc)
    if response.status_code == 404:
        return _NOT_FOUND
    if response.status_code != 200:
        return _upstream_failed(f"status_{response.status_code}", None)
    try:
        Account.model_validate_json(response.content)
    except ValidationError as exc:
        return _upstream_failed("bad_body", exc)
    return _OK


def _upstream_failed(reason: str, exc: BaseException | None) -> str:
    UPSTREAM_ERRORS.labels(reason=reason).inc()
    emit("upstream.failed", reason=reason, exception=type(exc).__name__ if exc else None)
    return reason


async def check_accounts(client: httpx2.AsyncClient, from_id: UUID, to_id: UUID) -> None:
    """Both A2 calls run at once. 404 on either side wins; any other failure is 503. No retry."""
    results = await asyncio.gather(_check_one(client, from_id), _check_one(client, to_id))
    if _NOT_FOUND in results:
        raise ApiError(404, ErrorCode.ACCOUNT_NOT_FOUND, phase="existence_check")
    if any(result != _OK for result in results):
        raise ApiError(503, ErrorCode.UPSTREAM_UNAVAILABLE, phase="existence_check")


# ---- the transfer transaction -------------------------------------------------------------


class _Repeat(Exception):
    """The ID already exists. `stored` is None when it must be re-read after the rollback."""

    def __init__(self, stored: Mapping[str, Any] | None) -> None:
        self.stored = stored


class _CommitFailed(Exception):
    """COMMIT was sent and its reply did not arrive."""


async def _rollback(tr: Any) -> None:
    try:
        await tr.rollback()
    except Exception:  # noqa: BLE001, S110  # a broken connection is terminated by the pool on release
        pass


async def _locked_transfer(conn: asyncpg.Connection, body: TransferCreate) -> tuple[int, Transfer]:
    tr = conn.transaction()
    await tr.start()
    try:
        accounts: dict[UUID, Any] = {}
        for account_id in lock_order(body.from_account_id, body.to_account_id):
            row = await conn.fetchrow(_LOCK, account_id)
            if row is None:
                raise ApiError(404, ErrorCode.ACCOUNT_NOT_FOUND, phase="db")
            accounts[account_id] = row
        # After the locks: a concurrent duplicate waits on them, then finds the first request's row.
        stored = await conn.fetchrow(_STORED, body.id)
        if stored is not None:
            raise _Repeat(stored)
        sender, receiver = accounts[body.from_account_id], accounts[body.to_account_id]
        if sender["currency"] != receiver["currency"]:
            raise ApiError(422, ErrorCode.CURRENCY_MISMATCH, phase="db")
        if sender["balance"] < body.amount:
            raise ApiError(422, ErrorCode.INSUFFICIENT_FUNDS, phase="db")
        debit = await conn.fetchrow(_DEBIT, body.from_account_id, body.amount)
        credit = await conn.fetchrow(_CREDIT, body.to_account_id, body.amount)
        try:
            inserted = await conn.fetchrow(
                _INSERT, body.id, body.from_account_id, body.to_account_id, body.amount,
                sender["currency"], body.reference, debit["balance"], credit["balance"],
            )
        except asyncpg.UniqueViolationError as exc:
            raise _Repeat(None) from exc
    except BaseException:
        # Rejected or failed: nothing is written (D26).
        await _rollback(tr)
        raise
    try:
        await tr.commit()
    except Exception as exc:
        raise _CommitFailed() from exc
    return 201, Transfer(
        id=body.id,
        from_account_id=body.from_account_id,
        to_account_id=body.to_account_id,
        amount=body.amount,
        reference=body.reference,
        from_balance_after=debit["balance"],
        updated_at=debit["updated_at"],
        created_at=inserted["created_at"],
    )


async def _answer_repeat(conn: asyncpg.Connection, repeat: _Repeat, body: TransferCreate) -> tuple[int, Transfer]:
    stored = repeat.stored if repeat.stored is not None else await conn.fetchrow(_STORED, body.id)
    if stored is None or not same_transfer(stored, body):
        raise ApiError(409, ErrorCode.IDEMPOTENCY_CONFLICT, phase="db")
    return 200, _stored_result(stored)


async def run_transfer(pool: Any, body: TransferCreate) -> tuple[int, Transfer]:
    """One transaction on the primary. Raises ApiError for every non-2xx answer."""
    try:
        async with pool.acquire(timeout=ACQUIRE_TIMEOUT_S) as conn:
            try:
                return await _locked_transfer(conn, body)
            except _Repeat as repeat:
                return await _answer_repeat(conn, repeat, body)
    except ApiError:
        raise
    except _CommitFailed as failed:
        cause = failed.__cause__ or failed
        code = classify_db_error(cause, commit_sent=True)
        DB_ERRORS.labels(code=code.value).inc()
        raise ApiError(500, code, phase="commit", cause=cause) from failed
    except Exception as exc:
        code = classify_db_error(exc)
        DB_ERRORS.labels(code=code.value).inc()
        raise ApiError(status_for(code), code, phase="db", cause=exc) from exc
