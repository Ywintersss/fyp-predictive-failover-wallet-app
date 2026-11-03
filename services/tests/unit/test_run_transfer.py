import uuid
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from datetime import UTC, datetime
from decimal import Decimal
from typing import Any

import asyncpg
import pytest
from asyncpg import exceptions as pg
from wallet_contract.models.transactions import TransferCreate

from wallet_services.errors import ApiError
from wallet_services.transaction.logic import run_transfer

LOW = uuid.UUID("00000000-0000-4000-8000-000000000001")
HIGH = uuid.UUID("00000000-0000-4000-8000-000000000002")
AT = datetime(2026, 11, 4, tzinfo=UTC)


class FakeTx:
    def __init__(self, commit_error: BaseException | None) -> None:
        self.commit_error = commit_error
        self.started = self.committed = self.rolled_back = False

    async def start(self) -> None:
        self.started = True

    async def commit(self) -> None:
        if self.commit_error is not None:
            raise self.commit_error
        self.committed = True

    async def rollback(self) -> None:
        self.rolled_back = True


class ScriptedConn:
    """Answers each statement by its first word; records every statement in order."""

    def __init__(self, *, currencies: dict[uuid.UUID, str] | None = None, balance: str = "100.0000",
                 fail_on: str | None = None, error: BaseException | None = None,
                 commit_error: BaseException | None = None) -> None:
        self.currencies = currencies or {LOW: "MYR", HIGH: "MYR"}
        self.balance = Decimal(balance)
        self.fail_on = fail_on
        self.error = error
        self.tx = FakeTx(commit_error)
        self.statements: list[str] = []

    def transaction(self) -> FakeTx:
        return self.tx

    async def fetchrow(self, query: str, *args: Any) -> Any:
        verb = query.split()[0]
        self.statements.append(f"{verb}:{args[0] if args else ''}")
        if self.fail_on == verb and self.error is not None:
            raise self.error
        if verb == "SELECT" and "FOR UPDATE" in query:
            return {"id": args[0], "currency": self.currencies[args[0]], "balance": self.balance}
        if verb == "SELECT":
            return None  # no stored transaction
        if verb == "UPDATE":
            return {"balance": self.balance - args[1], "updated_at": AT}
        if verb == "INSERT":
            return {"created_at": AT}
        raise AssertionError(query)


class OnePool:
    def __init__(self, conn: ScriptedConn) -> None:
        self.conn = conn

    def acquire(self, *, timeout: float | None = None) -> Any:
        @asynccontextmanager
        async def cm() -> AsyncIterator[ScriptedConn]:
            yield self.conn

        return cm()


def _body(sender: uuid.UUID = HIGH, receiver: uuid.UUID = LOW, amount: str = "10.00") -> TransferCreate:
    return TransferCreate.model_validate(
        {"id": str(uuid.uuid4()), "from_account_id": str(sender), "to_account_id": str(receiver), "amount": amount}
    )


async def test_success_locks_lower_uuid_first_and_commits() -> None:
    conn = ScriptedConn()
    status, transfer = await run_transfer(OnePool(conn), _body(sender=HIGH, receiver=LOW))
    assert status == 201
    assert conn.statements[:2] == [f"SELECT:{LOW}", f"SELECT:{HIGH}"]
    assert transfer.from_balance_after == Decimal("90.0000")
    assert transfer.updated_at == transfer.created_at == AT
    assert conn.tx.committed and not conn.tx.rolled_back


async def test_currency_mismatch_is_422_and_writes_nothing() -> None:
    conn = ScriptedConn(currencies={LOW: "MYR", HIGH: "SGD"})
    with pytest.raises(ApiError) as caught:
        await run_transfer(OnePool(conn), _body())
    assert (caught.value.status, caught.value.code) == (422, "CURRENCY_MISMATCH")
    assert not any(s.startswith(("UPDATE", "INSERT")) for s in conn.statements)
    assert conn.tx.rolled_back and not conn.tx.committed


async def test_insufficient_funds_is_422_and_writes_nothing() -> None:
    conn = ScriptedConn(balance="5.0000")
    with pytest.raises(ApiError) as caught:
        await run_transfer(OnePool(conn), _body(amount="10.00"))
    assert (caught.value.status, caught.value.code) == (422, "INSUFFICIENT_FUNDS")
    assert not any(s.startswith(("UPDATE", "INSERT")) for s in conn.statements)
    assert conn.tx.rolled_back


async def test_exact_balance_is_allowed() -> None:
    status, transfer = await run_transfer(OnePool(ScriptedConn(balance="10.0000")), _body(amount="10.00"))
    assert status == 201 and transfer.from_balance_after == Decimal("0.0000")


@pytest.mark.parametrize("error", [ConnectionResetError(), pg.AdminShutdownError("x"), pg.QueryCanceledError("x")])
async def test_failure_before_commit_is_503(error: BaseException) -> None:
    conn = ScriptedConn(fail_on="UPDATE", error=error)
    with pytest.raises(ApiError) as caught:
        await run_transfer(OnePool(conn), _body())
    assert (caught.value.status, caught.value.code, caught.value.phase) == (503, "DB_UNAVAILABLE", "db")
    assert conn.tx.rolled_back


@pytest.mark.parametrize(
    "error", [ConnectionResetError(), pg.ConnectionDoesNotExistError("x"), asyncpg.InterfaceError("connection is closed")]
)
async def test_failure_raised_by_commit_is_500(error: BaseException) -> None:
    conn = ScriptedConn(commit_error=error)
    with pytest.raises(ApiError) as caught:
        await run_transfer(OnePool(conn), _body())
    assert (caught.value.status, caught.value.code, caught.value.phase) == (500, "INTERNAL_ERROR", "commit")
    assert caught.value.cause is error


async def test_bug_before_commit_is_500() -> None:
    conn = ScriptedConn(fail_on="INSERT", error=pg.UndefinedColumnError("x"))
    with pytest.raises(ApiError) as caught:
        await run_transfer(OnePool(conn), _body())
    assert (caught.value.status, caught.value.code) == (500, "INTERNAL_ERROR")
    assert conn.tx.rolled_back


async def test_acquire_timeout_is_503() -> None:
    class DeadPool:
        def acquire(self, *, timeout: float | None = None) -> Any:
            @asynccontextmanager
            async def cm() -> AsyncIterator[None]:
                raise TimeoutError
                yield  # pragma: no cover

            return cm()

    with pytest.raises(ApiError) as caught:
        await run_transfer(DeadPool(), _body())
    assert (caught.value.status, caught.value.code) == (503, "DB_UNAVAILABLE")
