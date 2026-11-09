"""Query Service without a database: the replica guard (D185), Q1 to Q7, cursors and failures (brief 4.6, 5.1)."""

import csv
import io
import json
import uuid
from collections.abc import AsyncIterator, Callable
from contextlib import asynccontextmanager
from datetime import UTC, datetime, timedelta
from decimal import Decimal
from typing import Any

import pytest
from asyncpg import exceptions as pg
from fastapi.testclient import TestClient
from prometheus_client import REGISTRY

from tests.unit.fakes import FakePool, factory
from wallet_services import cursor
from wallet_services.query.app import create_app
from wallet_services.settings import ServiceSettings

SETTINGS = ServiceSettings(pool_host="db.test", pool_port=6432, port=8000, reader_password="reader-pw")
ME = uuid.UUID("11111111-1111-4111-8111-111111111111")
YOU = uuid.UUID("22222222-2222-4222-8222-222222222222")
AT = datetime(2026, 11, 9, 6, 30, tzinfo=UTC)


class QueryConn:
    """Answers each statement by its `/* tag */`; records the transaction each statement ran in."""

    def __init__(self, answers: dict[str, Any] | None = None, *, recovery: list[bool] | None = None,
                 server: str = "10.244.0.12/32", error: BaseException | None = None) -> None:
        self.answers = answers or {}
        self.recovery = list(recovery if recovery is not None else [True])
        self.server = server
        self.error = error
        self.log: list[tuple[str, tuple[Any, ...], tuple[int, bool] | None]] = []
        self.transactions = 0
        self.current: tuple[int, bool] | None = None

    @asynccontextmanager
    async def _tx(self, readonly: bool) -> AsyncIterator[None]:
        self.transactions += 1
        self.current = (self.transactions, readonly)
        try:
            yield
        finally:
            self.current = None

    def transaction(self, *, readonly: bool = False, **_kw: Any) -> Any:
        return self._tx(readonly)

    def _answer(self, query: str, args: tuple[Any, ...]) -> Any:
        tag = query.split("*/", 1)[0].removeprefix("/*").strip()
        self.log.append((tag, args, self.current))
        if tag == "guard":
            in_recovery = self.recovery.pop(0) if len(self.recovery) > 1 else self.recovery[0]
            return (in_recovery, self.server)
        if self.error is not None:
            raise self.error
        answer = self.answers.get(tag)
        return answer(*args) if callable(answer) else answer

    async def fetchrow(self, query: str, *args: Any) -> Any:
        return self._answer(query, args)

    async def fetch(self, query: str, *args: Any) -> Any:
        return self._answer(query, args) or []

    async def fetchval(self, query: str, *args: Any) -> Any:
        return self._answer(query, args)

    def tags(self) -> list[str]:
        return [tag for tag, _, _ in self.log]


def _client(conn: QueryConn, **sizes: Any) -> tuple[TestClient, FakePool]:
    pool = FakePool(conn, **sizes)
    return TestClient(create_app(SETTINGS, pool_factory=factory(pool))), pool


def _events(out: str, event_type: str) -> list[dict[str, Any]]:
    lines = [json.loads(line) for line in out.splitlines() if line.startswith("{")]
    return [line for line in lines if line["event_type"] == event_type]


def _account(n: int, at: datetime = AT) -> dict[str, Any]:
    return {"id": uuid.UUID(int=n), "owner_name": f"Owner {n}", "currency": "MYR", "created_at": at}


def _tx(n: int, *, kind: str = "transfer", sender: uuid.UUID | None = ME, receiver: uuid.UUID = YOU,
        at: datetime = AT, amount: str = "12.3400") -> dict[str, Any]:
    return {
        "id": uuid.UUID(int=n), "kind": kind, "from_account_id": sender if kind == "transfer" else None,
        "to_account_id": receiver, "amount": Decimal(amount), "reference": None, "created_at": at,
        "from_name": "Me" if kind == "transfer" and sender == ME else ("You" if kind == "transfer" else None),
        "to_name": "You" if receiver == YOU else "Me",
    }


# ---- the replica guard (D185) ---------------------------------------------------------------


def _refused() -> float:
    return REGISTRY.get_sample_value("wallet_query_refused_total", {"route": "q2"}) or 0.0


def test_guard_serves_on_a_replica_refuses_on_the_primary_and_latches_nothing(capsys: pytest.CaptureFixture[str]) -> None:
    row = {**_account(1), "id": ME, "balance": Decimal("10.0000"), "updated_at": AT}
    conn = QueryConn({"q2": row}, recovery=[True, False, True])
    client, pool = _client(conn)
    before = _refused()
    with client:
        capsys.readouterr()
        first = client.get(f"/api/query/accounts/{ME}")
        refused = client.get(f"/api/query/accounts/{ME}")
        again = client.get(f"/api/query/accounts/{ME}")
    assert (first.status_code, refused.status_code, again.status_code) == (200, 503, 200)
    assert refused.json()["error"]["code"] == "DB_UNAVAILABLE"
    (event,) = _events(capsys.readouterr().out, "query.refused")
    assert event["attrs"] == {"route": "q2", "server": "10.244.0.12/32"}
    assert _refused() == before + 1
    assert conn.tags() == ["guard", "q2", "guard", "guard", "q2"]  # the refused request never read
    assert (pool.released, pool.held) == (3, 0)


def test_check_and_read_share_one_read_only_transaction_on_one_connection() -> None:
    conn = QueryConn({"q2": {**_account(1), "id": ME, "balance": Decimal("1.0000"), "updated_at": AT}})
    client, pool = _client(conn)
    with client:
        client.get(f"/api/query/accounts/{ME}")
    (guard_tx, read_tx) = [tx for _, _, tx in conn.log]
    assert guard_tx == read_tx == (1, True)  # same transaction, BEGIN READ ONLY
    assert pool.acquire_timeouts == [2]


def test_the_pool_is_the_reader_pool_with_the_reader_password() -> None:
    seen: list[str] = []

    async def make(_settings: ServiceSettings, password: str) -> FakePool:
        seen.append(password)
        return FakePool(QueryConn())

    with TestClient(create_app(SETTINGS, pool_factory=make)):
        pass
    assert seen == ["reader-pw"]


def test_s1_reports_a_replica() -> None:
    conn = QueryConn()
    conn.answers = {}
    client, _ = _client(conn)

    async def fetchval(_query: str, *_args: Any) -> bool:
        return True

    conn.fetchval = fetchval  # type: ignore[method-assign]
    with client:
        body = client.get("/api/status/query").json()
    assert (body["service"], body["db_role"]) == ("query", "replica")


# ---- Q1 and cursors -------------------------------------------------------------------------


def test_q1_pages_with_a_keyset_cursor() -> None:
    rows = [_account(n, AT + timedelta(seconds=n)) for n in (1, 2, 3)]
    conn = QueryConn({"q1-first": rows, "q1-next": rows[2:]})
    client, _ = _client(conn)
    with client:
        page = client.get("/api/query/accounts", params={"limit": 2}).json()
        assert [item["id"] for item in page["items"]] == [str(uuid.UUID(int=1)), str(uuid.UUID(int=2))]
        assert page["next_cursor"] == cursor.encode("q1", rows[1]["created_at"], rows[1]["id"])
        last = client.get("/api/query/accounts", params={"limit": 2, "cursor": page["next_cursor"]}).json()
    assert last == {"items": [{"id": str(uuid.UUID(int=3)), "owner_name": "Owner 3", "currency": "MYR"}], "next_cursor": None}
    assert conn.log[1][1] == (3,)  # limit + 1 to see whether a next page exists
    assert conn.log[3][1] == (rows[1]["created_at"], rows[1]["id"], 3)


def test_q1_default_limit_is_50() -> None:
    conn = QueryConn({"q1-first": []})
    client, _ = _client(conn)
    with client:
        assert client.get("/api/query/accounts").json() == {"items": [], "next_cursor": None}
    assert conn.log[1][1] == (51,)


@pytest.mark.parametrize("bad", ["garbage", cursor.encode("q3", AT, ME)])
def test_q1_malformed_or_foreign_cursor_is_422_before_the_database(bad: str) -> None:
    conn = QueryConn()
    client, pool = _client(conn)
    with client:
        response = client.get("/api/query/accounts", params={"cursor": bad})
    assert (response.status_code, response.json()["error"]["code"]) == (422, "VALIDATION_ERROR")
    assert pool.acquire_timeouts == []


@pytest.mark.parametrize("limit", [0, 51])
def test_q1_limit_out_of_range_is_422(limit: int) -> None:
    client, _ = _client(QueryConn())
    with client:
        assert client.get("/api/query/accounts", params={"limit": limit}).status_code == 422


# ---- Q2 -------------------------------------------------------------------------------------


def test_q2_unknown_account_is_404() -> None:
    client, _ = _client(QueryConn({"q2": None}))
    with client:
        response = client.get(f"/api/query/accounts/{ME}")
    assert (response.status_code, response.json()["error"]["code"]) == (404, "ACCOUNT_NOT_FOUND")


# ---- Q3 -------------------------------------------------------------------------------------


def _history_conn(rows: list[dict[str, Any]], exists: bool = True) -> QueryConn:
    return QueryConn({tag: rows for tag in ("q3-all", "q3-in", "q3-out")} | {"account-exists": exists})


@pytest.mark.parametrize(("direction", "tag"), [(None, "q3-all"), ("in", "q3-in"), ("out", "q3-out")])
def test_q3_direction_picks_its_statement(direction: str | None, tag: str) -> None:
    conn = _history_conn([_tx(1)])
    client, _ = _client(conn)
    params = {"direction": direction} if direction else {}
    with client:
        assert client.get(f"/api/query/accounts/{ME}/transactions", params=params).status_code == 200
    assert conn.tags() == ["guard", tag]
    assert conn.log[1][1] == (ME, 21)


def test_q3_rows_are_seen_from_the_requested_account() -> None:
    rows = [_tx(1, sender=ME, receiver=YOU), _tx(2, sender=YOU, receiver=ME), _tx(3, kind="topup", receiver=ME)]
    client, _ = _client(_history_conn(rows))
    with client:
        items = client.get(f"/api/query/accounts/{ME}/transactions").json()["items"]
    assert [(i["direction"], i["counterparty_id"], i["counterparty_name"]) for i in items] == [
        ("sent", str(YOU), "You"), ("received", str(YOU), "You"), ("topup", None, None),
    ]
    assert items[0]["amount"] == "12.3400"


def test_q3_cursor_round_trip() -> None:
    rows = [_tx(n, at=AT - timedelta(minutes=n)) for n in (1, 2, 3)]
    conn = _history_conn(rows)
    client, _ = _client(conn)
    with client:
        page = client.get(f"/api/query/accounts/{ME}/transactions", params={"limit": 2}).json()
        assert page["next_cursor"] == cursor.encode("q3", rows[1]["created_at"], rows[1]["id"])
        conn.answers["q3-all-next"] = rows[2:]
        last = client.get(f"/api/query/accounts/{ME}/transactions",
                          params={"limit": 2, "cursor": page["next_cursor"]}).json()
    assert [i["id"] for i in last["items"]] == [str(uuid.UUID(int=3))] and last["next_cursor"] is None
    assert conn.log[-1][0] == "q3-all-next"
    assert conn.log[-1][1] == (ME, 3, rows[1]["created_at"], rows[1]["id"])


def test_q3_unknown_account_is_404_and_a_known_empty_one_is_200() -> None:
    client, _ = _client(_history_conn([], exists=False))
    with client:
        assert client.get(f"/api/query/accounts/{ME}/transactions").status_code == 404
    client, _ = _client(_history_conn([], exists=True))
    with client:
        assert client.get(f"/api/query/accounts/{ME}/transactions").json() == {"items": [], "next_cursor": None}


def test_q3_bad_direction_is_422() -> None:
    client, _ = _client(_history_conn([]))
    with client:
        assert client.get(f"/api/query/accounts/{ME}/transactions", params={"direction": "sideways"}).status_code == 422


# ---- Q4 -------------------------------------------------------------------------------------


def test_q4_returns_names_joined_at_query_time() -> None:
    client, _ = _client(QueryConn({"transaction": _tx(9)}))
    with client:
        body = client.get(f"/api/query/transactions/{uuid.UUID(int=9)}").json()
    assert (body["kind"], body["from_name"], body["to_name"], body["amount"]) == ("transfer", "Me", "You", "12.3400")


def test_q4_unknown_is_404_transaction_not_found() -> None:
    client, _ = _client(QueryConn({"transaction": None}))
    with client:
        response = client.get(f"/api/query/transactions/{uuid.UUID(int=9)}")
    assert (response.status_code, response.json()["error"]["code"]) == (404, "TRANSACTION_NOT_FOUND")


# ---- Q5 -------------------------------------------------------------------------------------


def test_q5_month_in_kuala_lumpur_computed_in_sql() -> None:
    conn = QueryConn({"q5": {"exists": True, "money_in": Decimal("15.0000"), "money_out": Decimal("0")}})
    client, _ = _client(conn)
    with client:
        body = client.get(f"/api/query/accounts/{ME}/summary", params={"month": "2026-11"}).json()
    assert body == {"account_id": str(ME), "month": "2026-11", "money_in": "15.0000", "money_out": "0.0000",
                    "time_zone": "Asia/Kuala_Lumpur"}
    assert conn.log[1][1] == (ME, 2026, 11)


def test_q5_sql_uses_kuala_lumpur_boundaries() -> None:
    from wallet_services.query import reads

    assert "make_date($2, $3, 1)::timestamp AT TIME ZONE 'Asia/Kuala_Lumpur'" in reads.Q5
    assert "interval '1 month'" in reads.Q5
    assert "to_account_id = $1" in reads.Q5 and "from_account_id = $1" in reads.Q5


@pytest.mark.parametrize("month", ["2026-13", "2026-1", "26-01", "2026-１１"])
def test_q5_bad_month_is_422(month: str) -> None:
    client, _ = _client(QueryConn())
    with client:
        assert client.get(f"/api/query/accounts/{ME}/summary", params={"month": month}).status_code == 422


def test_q5_unknown_account_is_404() -> None:
    client, _ = _client(QueryConn({"q5": {"exists": False, "money_in": Decimal(0), "money_out": Decimal(0)}}))
    with client:
        assert client.get(f"/api/query/accounts/{ME}/summary", params={"month": "2026-11"}).status_code == 404


# ---- Q6 -------------------------------------------------------------------------------------


def _export(conn: QueryConn, **params: str) -> Any:
    client, _ = _client(conn)
    with client:
        return client.get(f"/api/query/accounts/{ME}/export.csv", params={"from": "2026-11-01", "to": "2026-11-30", **params})


def test_q6_csv_header_rows_and_quoting() -> None:
    row = {**_tx(1, sender=YOU, receiver=ME), "reference": 'rent, "november"'}
    response = _export(QueryConn({"q6": [row]}))
    assert response.status_code == 200 and response.headers["content-type"].startswith("text/csv")
    lines = list(csv.reader(io.StringIO(response.text)))
    assert lines[0] == ["id", "created_at", "direction", "counterparty_id", "counterparty_name", "amount", "reference"]
    assert lines[1] == [str(uuid.UUID(int=1)), "2026-11-09T06:30:00Z", "received", str(YOU), "You", "12.3400", 'rent, "november"']
    assert "truncated" not in response.text


def test_q6_stops_at_10000_rows_with_the_comment_line() -> None:
    rows = [_tx(n) for n in range(10001)]
    conn = QueryConn({"q6": rows})
    response = _export(conn)
    lines = response.text.splitlines()
    assert len(lines) == 1 + 10000 + 1
    assert lines[-1] == "# truncated at 10000 rows"
    assert conn.log[1][1][-1] == 10001


def test_q6_passes_the_dates_for_sql_to_bound_in_kuala_lumpur() -> None:
    from datetime import date

    from wallet_services.query import reads

    conn = QueryConn({"q6": [_tx(1)]})
    _export(conn)
    assert conn.log[1][1][:3] == (ME, date(2026, 11, 1), date(2026, 11, 30))
    assert "($2::date)::timestamp AT TIME ZONE 'Asia/Kuala_Lumpur'" in reads.Q6
    assert "($3::date + 1)::timestamp AT TIME ZONE 'Asia/Kuala_Lumpur'" in reads.Q6


def test_q6_errors_are_a_json_envelope() -> None:
    response = _export(QueryConn({"q6": [], "account-exists": False}))
    assert response.status_code == 404
    assert response.headers["content-type"].startswith("application/json")
    assert response.json()["error"]["code"] == "ACCOUNT_NOT_FOUND"


def test_q6_bad_date_is_a_json_422() -> None:
    response = _export(QueryConn(), **{"from": "yesterday"})
    assert response.status_code == 422 and response.json()["error"]["code"] == "VALIDATION_ERROR"


# ---- Q7 -------------------------------------------------------------------------------------


def test_q7_most_recent_recipients() -> None:
    rows = [{"account_id": YOU, "owner_name": "You", "last_sent_at": AT}]
    conn = QueryConn({"q7": rows})
    client, _ = _client(conn)
    with client:
        body = client.get(f"/api/query/accounts/{ME}/recipients").json()
    assert body == {"items": [{"account_id": str(YOU), "owner_name": "You", "last_sent_at": "2026-11-09T06:30:00Z"}]}
    assert conn.log[1][1] == (ME, 5)


def test_q7_unknown_account_is_404_and_limit_above_10_is_422() -> None:
    client, _ = _client(QueryConn({"q7": [], "account-exists": False}))
    with client:
        assert client.get(f"/api/query/accounts/{ME}/recipients").status_code == 404
        assert client.get(f"/api/query/accounts/{ME}/recipients", params={"limit": 11}).status_code == 422


# ---- database failures ----------------------------------------------------------------------


@pytest.mark.parametrize(
    ("make_pool", "phase", "status"),
    [
        (lambda: FakePool(acquire_error=TimeoutError(), size=10, idle=0), "acquire", 503),
        (lambda: FakePool(QueryConn(error=pg.QueryCanceledError("statement timeout"))), "query", 503),
        (lambda: FakePool(QueryConn(error=pg.UndefinedColumnError("bug"))), "query", 500),
    ],
)
def test_db_failure_emits_db_failed_with_the_route(make_pool: Callable[[], FakePool], phase: str, status: int,
                                                   capsys: pytest.CaptureFixture[str]) -> None:
    pool = make_pool()
    with TestClient(create_app(SETTINGS, pool_factory=factory(pool))) as client:
        capsys.readouterr()
        response = client.get(f"/api/query/accounts/{ME}/recipients")
    assert response.status_code == status
    (event,) = _events(capsys.readouterr().out, "db.failed")
    assert (event["attrs"]["route"], event["attrs"]["phase"]) == ("q7", phase)
    assert event["attrs"]["pool_max"] == 10
    assert pool.held == 0
