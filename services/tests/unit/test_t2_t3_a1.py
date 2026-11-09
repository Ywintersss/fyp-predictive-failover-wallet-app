"""T2 (top-up), T3 (transaction by ID) and A1 (open an account) against fakes (brief 4.9, 5.1 item 8)."""

import json
import uuid
from datetime import UTC, datetime
from decimal import Decimal
from typing import Any

import httpx2
import pytest
from asyncpg import exceptions as pg
from fastapi.testclient import TestClient

from tests.unit.fakes import SETTINGS, FakePool, TaggedConn, factory
from tests.unit.test_run_transfer import FakeTx
from wallet_services.account.app import create_app as create_account_app
from wallet_services.transaction.app import create_app as create_transaction_app
from wallet_services.transaction.topup import run_topup

ME = uuid.UUID("11111111-1111-4111-8111-111111111111")
YOU = uuid.UUID("22222222-2222-4222-8222-222222222222")
AT = datetime(2026, 11, 9, 6, 30, tzinfo=UTC)
LATER = datetime(2026, 11, 9, 6, 31, tzinfo=UTC)


def _events(out: str) -> list[dict[str, Any]]:
    lines = [json.loads(line) for line in out.splitlines() if line.startswith("{")]
    return [e for e in lines if not e["event_type"].startswith("service.")]


# ---- T2 -------------------------------------------------------------------------------------


class TopupConn:
    """The top-up transaction's statements by their first words. `stored` is a row already under that ID."""

    def __init__(self, *, exists: bool = True, balance: str = "100.0000", stored: dict[str, Any] | None = None,
                 fail_on: str | None = None, error: BaseException | None = None,
                 commit_error: BaseException | None = None) -> None:
        self.exists, self.balance, self.stored = exists, Decimal(balance), stored
        self.fail_on, self.error = fail_on, error
        self.tx = FakeTx(commit_error)
        self.statements: list[str] = []

    def transaction(self) -> FakeTx:
        return self.tx

    async def fetchrow(self, query: str, *args: Any) -> Any:
        verb = "LOCK" if "FOR UPDATE" in query else query.split()[0]
        self.statements.append(verb)
        if self.fail_on == verb and self.error is not None:
            raise self.error
        if verb == "LOCK":
            return {"id": args[0], "currency": "MYR", "balance": self.balance} if self.exists else None
        if verb == "SELECT":
            return self.stored
        if verb == "UPDATE":
            return {"balance": self.balance + args[1], "updated_at": AT}
        if verb == "INSERT":
            return {"created_at": AT}
        raise AssertionError(query)


def _topup(**overrides: Any) -> dict[str, Any]:
    return {"id": str(uuid.uuid4()), "account_id": str(ME), "amount": "50.00", **overrides}


def _stored(body: dict[str, Any], **overrides: Any) -> dict[str, Any]:
    return {"id": uuid.UUID(body["id"]), "kind": "topup", "from_account_id": None, "to_account_id": ME,
            "amount": Decimal(body["amount"]), "reference": None, "from_balance_after": None,
            "to_balance_after": Decimal("150.0000"), "created_at": LATER, **overrides}


def _tx_client(conn: Any, n1: list[httpx2.Request] | None = None) -> TestClient:
    def record(request: httpx2.Request) -> httpx2.Response:
        if n1 is not None:
            n1.append(request)
        return httpx2.Response(204)

    def no_account_calls(_request: httpx2.Request) -> httpx2.Response:
        raise AssertionError("T2 never calls the Account Service (README rule 2)")

    return TestClient(create_transaction_app(
        SETTINGS, pool_factory=factory(FakePool(conn)), transport=httpx2.MockTransport(no_account_calls),
        notification_transport=httpx2.MockTransport(record),
    ))


def test_t2_new_top_up_is_201_one_transaction_and_no_n1(capsys: pytest.CaptureFixture[str]) -> None:
    conn, n1 = TopupConn(), []
    body = _topup()
    with _tx_client(conn, n1) as client:
        capsys.readouterr()
        response = client.post("/api/topups", json=body)
    assert response.status_code == 201
    assert response.json() == {"id": body["id"], "account_id": str(ME), "amount": "50.0000",
                               "balance_after": "150.0000", "updated_at": "2026-11-09T06:30:00Z",
                               "created_at": "2026-11-09T06:30:00Z"}
    assert conn.statements == ["LOCK", "SELECT", "UPDATE", "INSERT"]
    assert conn.tx.committed and n1 == []
    assert _events(capsys.readouterr().out) == []  # no event for a success


def test_t2_repeat_is_200_with_the_stored_result_and_writes_nothing() -> None:
    body = _topup(amount="50.0")
    conn = TopupConn(stored=_stored(body))
    with _tx_client(conn) as client:
        response = client.post("/api/topups", json=body)
    assert response.status_code == 200
    assert (response.json()["balance_after"], response.json()["updated_at"]) == ("150.0000", "2026-11-09T06:31:00Z")
    assert "UPDATE" not in conn.statements and not conn.tx.committed


@pytest.mark.parametrize(
    "overrides",
    [{"amount": Decimal("49.99")}, {"to_account_id": YOU}, {"kind": "transfer", "from_account_id": YOU}],
    ids=["amount", "account", "a-transfer"],
)
def test_t2_same_id_different_payload_is_409(overrides: dict[str, Any], capsys: pytest.CaptureFixture[str]) -> None:
    body = _topup()
    with _tx_client(TopupConn(stored=_stored(body, **overrides))) as client:
        capsys.readouterr()
        response = client.post("/api/topups", json=body)
    assert (response.status_code, response.json()["error"]["code"]) == (409, "IDEMPOTENCY_CONFLICT")
    assert [(e["event_type"], e["attrs"]) for e in _events(capsys.readouterr().out)] == [
        ("topup.rejected", {"code": "IDEMPOTENCY_CONFLICT"})]


def test_t2_unknown_account_is_404_from_inside_the_transaction() -> None:
    conn = TopupConn(exists=False)
    with _tx_client(conn) as client:
        response = client.post("/api/topups", json=_topup())
    assert (response.status_code, response.json()["error"]["code"]) == (404, "ACCOUNT_NOT_FOUND")
    assert conn.statements == ["LOCK"] and conn.tx.rolled_back


@pytest.mark.parametrize("amount", ["10000.01", "0", "-1", 5])
def test_t2_amount_validation_is_422(amount: Any) -> None:
    conn = TopupConn()
    with _tx_client(conn) as client:
        assert client.post("/api/topups", json=_topup(amount=amount)).status_code == 422
    assert conn.statements == []


def test_t2_failure_is_topup_failed_with_phase_and_pool_sizes(capsys: pytest.CaptureFixture[str]) -> None:
    conn = TopupConn(fail_on="UPDATE", error=pg.AdminShutdownError("x"))
    with _tx_client(conn) as client:
        capsys.readouterr()
        response = client.post("/api/topups", json=_topup())
    assert response.status_code == 503
    (event,) = _events(capsys.readouterr().out)
    assert event["event_type"] == "topup.failed"
    assert set(event["attrs"]) == {"code", "phase", "exception", "sqlstate", "pool_size", "pool_idle", "pool_max"}
    assert event["attrs"]["phase"] == "query" and conn.tx.rolled_back


async def test_t2_commit_failure_is_500_phase_commit() -> None:
    from wallet_contract.models.transactions import TopUpCreate

    pool = FakePool(TopupConn(commit_error=ConnectionResetError()))
    body = TopUpCreate.model_validate(_topup())
    with pytest.raises(Exception) as caught:  # noqa: PT011
        await run_topup(pool, body)
    error = caught.value
    assert (error.status, error.code, error.phase) == (500, "INTERNAL_ERROR", "commit")  # type: ignore[attr-defined]
    assert pool.held == 0


async def test_t2_concurrent_duplicate_insert_is_answered_as_a_repeat() -> None:
    from wallet_contract.models.transactions import TopUpCreate

    body = _topup()
    conn = TopupConn(fail_on="INSERT", error=pg.UniqueViolationError("dup"))
    stored = _stored(body)
    reads = iter([None, stored])  # absent at first, present after the rollback

    async def fetchrow(query: str, *args: Any) -> Any:
        if query.split()[0] == "SELECT" and "FOR UPDATE" not in query:
            conn.statements.append("SELECT")
            return next(reads)
        return await TopupConn.fetchrow(conn, query, *args)

    conn.fetchrow = fetchrow  # type: ignore[method-assign]
    status, result = await run_topup(FakePool(conn), TopUpCreate.model_validate(body))
    assert (status, result.balance_after) == (200, Decimal("150.0000"))
    assert conn.tx.rolled_back


# ---- T3 -------------------------------------------------------------------------------------


def test_t3_reads_the_primary_with_names() -> None:
    row = {"id": uuid.UUID(int=5), "kind": "topup", "from_account_id": None, "from_name": None,
           "to_account_id": ME, "to_name": "Me", "amount": Decimal("5.0000"), "reference": None, "created_at": AT}
    conn = TaggedConn({"transaction": row})
    with _tx_client(conn) as client:
        body = client.get(f"/api/transactions/{uuid.UUID(int=5)}").json()
    assert (body["kind"], body["from_name"], body["to_name"]) == ("topup", None, "Me")
    assert conn.log[0][1] == (uuid.UUID(int=5),)


def test_t3_unknown_is_404_and_a_database_failure_is_db_failed(capsys: pytest.CaptureFixture[str]) -> None:
    with _tx_client(TaggedConn({"transaction": None})) as client:
        response = client.get(f"/api/transactions/{uuid.uuid4()}")
    assert (response.status_code, response.json()["error"]["code"]) == (404, "TRANSACTION_NOT_FOUND")
    with _tx_client(TaggedConn(error=pg.QueryCanceledError("x"))) as client:
        capsys.readouterr()
        assert client.get(f"/api/transactions/{uuid.uuid4()}").status_code == 503
    (event,) = [e for e in _events(capsys.readouterr().out) if e["event_type"] == "db.failed"]
    assert (event["attrs"]["route"], event["attrs"]["phase"]) == ("t3", "query")


# ---- A1 -------------------------------------------------------------------------------------


def _account_row(account_id: uuid.UUID, name: str = "New Person") -> dict[str, Any]:
    return {"id": account_id, "owner_name": name, "currency": "MYR", "balance": Decimal("0.0000"),
            "created_at": AT, "updated_at": AT}


def _a1(conn: TaggedConn, body: dict[str, Any]) -> Any:
    with TestClient(create_account_app(SETTINGS, pool_factory=factory(FakePool(conn)))) as client:
        return client.post("/api/accounts", json=body)


def test_a1_with_an_id_is_201_with_a_zero_balance() -> None:
    new = uuid.uuid4()
    conn = TaggedConn({"a1-insert": _account_row(new)})
    response = _a1(conn, {"id": str(new), "owner_name": "  New Person "})
    assert response.status_code == 201
    assert (response.json()["balance"], response.json()["owner_name"]) == ("0.0000", "New Person")
    assert conn.log[0][1] == (new, "New Person", "MYR")
    assert conn.tags() == ["a1-insert"]


def test_a1_without_an_id_generates_a_uuid4() -> None:
    conn = TaggedConn({"a1-insert": lambda account_id, *_rest: _account_row(account_id)})
    response = _a1(conn, {"owner_name": "New Person"})
    assert response.status_code == 201
    assert uuid.UUID(response.json()["id"]).version == 4


def test_a1_repeat_with_the_same_name_and_currency_is_200() -> None:
    existing = uuid.uuid4()
    conn = TaggedConn({"a1-insert": None, "a1-read": _account_row(existing)})
    response = _a1(conn, {"id": str(existing), "owner_name": "New Person"})
    assert response.status_code == 200 and response.json()["id"] == str(existing)
    assert conn.tags() == ["a1-insert", "a1-read"]


def test_a1_same_id_different_name_is_409() -> None:
    existing = uuid.uuid4()
    response = _a1(TaggedConn({"a1-insert": None, "a1-read": _account_row(existing, "Someone Else")}),
                   {"id": str(existing), "owner_name": "New Person"})
    assert (response.status_code, response.json()["error"]["code"]) == (409, "IDEMPOTENCY_CONFLICT")


@pytest.mark.parametrize("body", [{"owner_name": ""}, {"owner_name": "x" * 81}, {"owner_name": "A", "currency": "SGD"},
                                  {"owner_name": "A", "id": str(uuid.uuid1())}, {"owner_name": "A", "balance": "5"}])
def test_a1_validation_is_422(body: dict[str, Any]) -> None:
    conn = TaggedConn()
    assert _a1(conn, body).status_code == 422
    assert conn.log == []


def test_a1_database_failure_is_db_failed(capsys: pytest.CaptureFixture[str]) -> None:
    pool = FakePool(acquire_error=TimeoutError())
    with TestClient(create_account_app(SETTINGS, pool_factory=factory(pool))) as client:
        capsys.readouterr()
        assert client.post("/api/accounts", json={"owner_name": "A"}).status_code == 503
    (event,) = [e for e in _events(capsys.readouterr().out) if e["event_type"] == "db.failed"]
    assert (event["attrs"]["route"], event["attrs"]["phase"]) == ("a1", "acquire")
