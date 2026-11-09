"""Notification Service without a database: N1, N2 and N3 (brief 4.7, D187, D189)."""

import json
import uuid
from datetime import UTC, datetime, timedelta
from decimal import Decimal
from typing import Any

import pytest
from asyncpg import exceptions as pg
from fastapi.testclient import TestClient

from tests.unit.fakes import FakePool, TaggedConn, factory
from wallet_services import cursor
from wallet_services.notification.app import create_app
from wallet_services.settings import ServiceSettings

SETTINGS = ServiceSettings(pool_host="db.test", pool_port=6432, port=8000, writer_password="writer-pw")
ME = uuid.UUID("11111111-1111-4111-8111-111111111111")
TX = uuid.UUID("33333333-3333-4333-8333-333333333333")
AT = datetime(2026, 11, 9, 6, 30, tzinfo=UTC)


def _client(conn: TaggedConn, **sizes: Any) -> tuple[TestClient, FakePool]:
    pool = FakePool(conn, **sizes)
    return TestClient(create_app(SETTINGS, pool_factory=factory(pool))), pool


def _events(out: str, event_type: str) -> list[dict[str, Any]]:
    lines = [json.loads(line) for line in out.splitlines() if line.startswith("{")]
    return [line for line in lines if line["event_type"] == event_type]


def _n1_body(**overrides: Any) -> dict[str, Any]:
    return {"transaction_id": str(TX), "account_id": str(ME), "message": "Received RM 12.34", "amount": "12.34", **overrides}


def _row(n: int, *, read: bool = False, at: datetime = AT) -> dict[str, Any]:
    return {"id": uuid.UUID(int=n), "account_id": ME, "transaction_id": uuid.UUID(int=1000 + n),
            "message": f"Received RM {n}.00", "amount": Decimal(f"{n}.0000"), "read_at": at if read else None,
            "created_at": at}


# ---- N1 -------------------------------------------------------------------------------------


@pytest.mark.parametrize("status", ["INSERT 0 1", "INSERT 0 0"], ids=["new", "repeat"])
def test_n1_answers_204_with_no_body_for_a_new_row_and_a_repeat(status: str) -> None:
    conn = TaggedConn({"n1": status})
    client, pool = _client(conn)
    with client:
        response = client.post("/internal/notifications", json=_n1_body())
    assert (response.status_code, response.content) == (204, b"")
    (tag, args, _), = conn.log
    assert tag == "n1"
    new_id, account_id, transaction_id, message, amount = args
    assert isinstance(new_id, uuid.UUID) and new_id.version == 4  # the server generates the ID
    assert (account_id, transaction_id, message, amount) == (ME, TX, "Received RM 12.34", Decimal("12.34"))
    assert pool.held == 0


def test_n1_sql_is_idempotent_on_the_pair() -> None:
    from wallet_services.notification import app as module

    assert "ON CONFLICT (transaction_id, account_id) DO NOTHING" in module.N1


@pytest.mark.parametrize(
    "body",
    [_n1_body(amount=12.34), _n1_body(message=""), _n1_body(message="x" * 281), _n1_body(extra="no"),
     {k: v for k, v in _n1_body().items() if k != "account_id"}],
    ids=["number", "empty", "long", "extra", "missing"],
)
def test_n1_validation_is_422(body: dict[str, Any]) -> None:
    conn = TaggedConn({"n1": "INSERT 0 1"})
    client, pool = _client(conn)
    with client:
        response = client.post("/internal/notifications", json=body)
    assert (response.status_code, response.json()["error"]["code"]) == (422, "VALIDATION_ERROR")
    assert pool.acquire_timeouts == []


def test_n1_unknown_account_or_transaction_is_422(capsys: pytest.CaptureFixture[str]) -> None:
    client, _ = _client(TaggedConn(error=pg.ForeignKeyViolationError("fk")))
    with client:
        capsys.readouterr()
        response = client.post("/internal/notifications", json=_n1_body())
    assert (response.status_code, response.json()["error"]["code"]) == (422, "VALIDATION_ERROR")
    assert _events(capsys.readouterr().out, "db.failed") == []


def test_n1_database_down_is_503_and_db_failed(capsys: pytest.CaptureFixture[str]) -> None:
    pool =FakePool(acquire_error=TimeoutError(), size=10, idle=0)
    with TestClient(create_app(SETTINGS, pool_factory=factory(pool))) as client:
        capsys.readouterr()
        response = client.post("/internal/notifications", json=_n1_body())
    assert response.status_code == 503
    (event,) = _events(capsys.readouterr().out, "db.failed")
    assert (event["attrs"]["route"], event["attrs"]["phase"], event["attrs"]["pool_idle"]) == ("n1", "acquire", 0)


# ---- N2 -------------------------------------------------------------------------------------

# An empty page is still one row: the count, with every page column null (the LEFT JOIN).
_EMPTY_PAGE = {"unread": 0, **dict.fromkeys(("id", "account_id", "transaction_id", "message", "amount", "read_at", "created_at"))}


def test_n2_sql_is_one_statement_with_the_count_as_a_scalar() -> None:
    from wallet_services.notification import app as module

    for sql in (module.N2_FIRST, module.N2_NEXT):
        assert "count(*) AS unread" in sql and "LEFT JOIN page p ON true" in sql
    assert not hasattr(module, "N2_UNREAD")


def test_n2_newest_first_with_read_flags_unread_count_and_cursor() -> None:
    rows = [_row(3, at=AT), _row(2, read=True, at=AT - timedelta(minutes=1)), _row(1, at=AT - timedelta(minutes=2))]
    conn = TaggedConn({"n2-first": [{**r, "unread": 2} for r in rows]})
    client, _ = _client(conn)
    with client:
        page = client.get("/api/notifications", params={"account_id": str(ME), "limit": 2}).json()
    assert [(i["id"], i["read"], i["amount"]) for i in page["items"]] == [
        (str(uuid.UUID(int=3)), False, "3.0000"), (str(uuid.UUID(int=2)), True, "2.0000"),
    ]
    assert page["unread_count"] == 2
    assert page["next_cursor"] == cursor.encode("n2", rows[1]["created_at"], rows[1]["id"])
    assert conn.log[0][1] == (ME, 3)
    assert conn.tags() == ["n2-first"]  # page and count in one statement, one snapshot


def test_n2_next_page_uses_the_cursor_and_default_limit_20() -> None:
    conn = TaggedConn({"n2-next": [_EMPTY_PAGE]})
    client, _ = _client(conn)
    token = cursor.encode("n2", AT, uuid.UUID(int=7))
    with client:
        page = client.get("/api/notifications", params={"account_id": str(ME), "cursor": token}).json()
    assert page == {"items": [], "next_cursor": None, "unread_count": 0}
    assert conn.log[0] == ("n2-next", (ME, 21, AT, uuid.UUID(int=7)), None)


def test_n2_unknown_account_is_an_empty_page_not_404() -> None:
    client, _ = _client(TaggedConn({"n2-first": [_EMPTY_PAGE]}))
    with client:
        response = client.get("/api/notifications", params={"account_id": str(uuid.uuid4())})
    assert response.status_code == 200 and response.json()["items"] == []


@pytest.mark.parametrize("params", [{"account_id": str(ME), "cursor": "junk"}, {"account_id": "nope"}, {}])
def test_n2_bad_input_is_422(params: dict[str, str]) -> None:
    client, pool = _client(TaggedConn())
    with client:
        assert client.get("/api/notifications", params=params).status_code == 422
    assert pool.acquire_timeouts == []


# ---- N3 -------------------------------------------------------------------------------------


def test_n3_marks_up_to_id_and_returns_the_unread_count() -> None:
    conn = TaggedConn({"n3": {"found": True, "unread": 1}})
    client, _ = _client(conn)
    target = uuid.UUID(int=2)
    with client:
        response = client.post("/api/notifications/read", json={"account_id": str(ME), "up_to_id": str(target)})
    assert response.json() == {"account_id": str(ME), "unread_count": 1}
    assert conn.log[0][:2] == ("n3", (ME, target))


def test_n3_sql_marks_at_or_before_the_target_by_created_at_and_id() -> None:
    from wallet_services.notification import app as module

    assert "(n.created_at, n.id) <= (t.created_at, t.id)" in module.N3
    assert "n.read_at IS NULL" in module.N3


def test_n3_unknown_up_to_id_is_422() -> None:
    client, _ = _client(TaggedConn({"n3": {"found": False, "unread": 4}}))
    with client:
        response = client.post("/api/notifications/read", json={"account_id": str(ME), "up_to_id": str(uuid.uuid4())})
    assert (response.status_code, response.json()["error"]["code"]) == (422, "VALIDATION_ERROR")


# ---- the service --------------------------------------------------------------------------


def test_writer_pool_with_the_writer_password_and_s1_reports_the_primary() -> None:
    seen: list[str] = []
    conn = TaggedConn()

    async def make(_settings: ServiceSettings, password: str) -> FakePool:
        seen.append(password)
        return FakePool(conn)

    async def fetchval(_query: str, *_args: Any) -> bool:
        return False

    conn.fetchval = fetchval  # type: ignore[method-assign]
    with TestClient(create_app(SETTINGS, pool_factory=make)) as client:
        body = client.get("/api/status/notification").json()
    assert seen == ["writer-pw"]
    assert (body["service"], body["db_role"]) == ("notification", "primary")
