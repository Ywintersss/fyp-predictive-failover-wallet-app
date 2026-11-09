import uuid
from datetime import UTC, datetime
from decimal import Decimal
from typing import Any

import asyncpg
import pytest
from asyncpg import exceptions as pg
from wallet_contract.models.transactions import TransferCreate

from tests.unit.fakes import FakePool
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


def OnePool(conn: ScriptedConn, **sizes: Any) -> FakePool:  # noqa: N802  # reads like the class it was
    return FakePool(conn, **sizes)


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
    assert (caught.value.status, caught.value.code, caught.value.phase) == (503, "DB_UNAVAILABLE", "query")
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
    with pytest.raises(ApiError) as caught:
        await run_transfer(FakePool(acquire_error=TimeoutError()), _body())
    assert (caught.value.status, caught.value.code) == (503, "DB_UNAVAILABLE")


# ---- the phase split and pool sizes (D186, brief 4.4) -------------------------------------


async def test_acquire_failure_is_phase_acquire_with_the_pool_sizes() -> None:
    # A full pool: size == max and nothing idle. That is how acquire tells a wait from a connect.
    pool = FakePool(acquire_error=TimeoutError(), size=10, idle=0, max_size=10)
    with pytest.raises(ApiError) as caught:
        await run_transfer(pool, _body())
    assert caught.value.phase == "acquire"
    assert caught.value.pool == {"pool_size": 10, "pool_idle": 0, "pool_max": 10}
    assert pool.released == 0  # nothing was acquired, so nothing is released


async def test_query_failure_is_phase_query_and_sizes_are_read_before_release() -> None:
    pool = OnePool(ScriptedConn(fail_on="UPDATE", error=ConnectionResetError()), size=3, idle=3, max_size=10)
    with pytest.raises(ApiError) as caught:
        await run_transfer(pool, _body())
    assert caught.value.phase == "query"
    # Read while this request still held its connection: one fewer idle than after the release.
    assert caught.value.pool == {"pool_size": 3, "pool_idle": 2, "pool_max": 10}
    assert (pool.released, pool.held) == (1, 0)


async def test_commit_failure_is_phase_commit_and_releases() -> None:
    pool = OnePool(ScriptedConn(commit_error=ConnectionResetError()))
    with pytest.raises(ApiError) as caught:
        await run_transfer(pool, _body())
    assert (caught.value.phase, caught.value.pool is not None) == ("commit", True)
    assert (pool.released, pool.held) == (1, 0)


@pytest.mark.parametrize(
    "conn",
    [ScriptedConn(), ScriptedConn(balance="1.0000"), ScriptedConn(currencies={LOW: "MYR", HIGH: "SGD"}),
     ScriptedConn(fail_on="INSERT", error=pg.UndefinedColumnError("x"))],
    ids=["success", "insufficient", "currency", "bug"],
)
async def test_the_connection_is_released_on_every_path(conn: ScriptedConn) -> None:
    pool = OnePool(conn)
    try:
        await run_transfer(pool, _body())
    except ApiError:
        pass
    assert (pool.released, pool.held) == (1, 0)


async def test_rejections_inside_the_transaction_are_labelled_query() -> None:
    with pytest.raises(ApiError) as caught:
        await run_transfer(OnePool(ScriptedConn(balance="1.0000")), _body())
    assert (caught.value.code, caught.value.phase, caught.value.pool) == ("INSUFFICIENT_FUNDS", "query", None)
