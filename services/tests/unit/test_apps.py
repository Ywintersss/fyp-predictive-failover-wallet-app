import json
import re
import uuid
from datetime import UTC, datetime
from decimal import Decimal

import httpx2
import pytest
from asyncpg import exceptions as pg
from fastapi.testclient import TestClient

from tests.unit.fakes import SETTINGS, FakeConn, FakePool, factory
from wallet_services.account.app import create_app as create_account_app
from wallet_services.transaction.app import create_app as create_transaction_app

CANONICAL = re.compile(r"^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$")
ACCOUNT_ID = uuid.UUID("b26e716d-611b-5249-80e3-ef020da47b16")
AT = datetime(2026, 1, 1, 0, 0, 1, tzinfo=UTC)
ROW = {
    "id": ACCOUNT_ID, "owner_name": "Aisyah Rahman", "currency": "MYR",
    "balance": Decimal("10000.0000"), "created_at": AT, "updated_at": AT,
}


def _events(out: str, *, lifecycle: bool = False) -> list[dict]:
    """Event lines from captured stdout. service.started and service.stopping are dropped unless asked for."""
    lines = [json.loads(line) for line in out.splitlines() if line.startswith("{")]
    return lines if lifecycle else [e for e in lines if not e["event_type"].startswith("service.")]


def _account_client(pool: FakePool) -> TestClient:
    return TestClient(create_account_app(SETTINGS, pool_factory=factory(pool)))


# ---- A2 ------------------------------------------------------------------------------------


def test_a2_returns_the_account() -> None:
    pool = FakePool(FakeConn(row=ROW))
    with _account_client(pool) as client:
        response = client.get(f"/api/accounts/{ACCOUNT_ID}")
    assert response.status_code == 200
    assert response.json() == {
        "id": str(ACCOUNT_ID), "owner_name": "Aisyah Rahman", "currency": "MYR", "balance": "10000.0000",
        "created_at": "2026-01-01T00:00:01Z", "updated_at": "2026-01-01T00:00:01Z",
    }
    assert pool.acquire_timeouts == [2]


def test_a2_404_echoes_the_request_id() -> None:
    request_id = str(uuid.uuid4())
    with _account_client(FakePool(FakeConn(row=None))) as client:
        response = client.get(f"/api/accounts/{ACCOUNT_ID}", headers={"X-Request-Id": request_id})
    assert response.status_code == 404
    error = response.json()["error"]
    assert (error["code"], error["request_id"], error["retryable"]) == ("ACCOUNT_NOT_FOUND", request_id, False)


def test_without_a_request_id_the_envelope_has_a_fresh_canonical_uuid() -> None:
    with _account_client(FakePool(FakeConn(row=None))) as client:
        first = client.get(f"/api/accounts/{ACCOUNT_ID}").json()["error"]["request_id"]
        second = client.get(f"/api/accounts/{ACCOUNT_ID}").json()["error"]["request_id"]
    assert CANONICAL.fullmatch(first) and CANONICAL.fullmatch(second)
    assert uuid.UUID(first).version == 4 and first != second


def test_malformed_run_id_still_succeeds_and_is_null_on_events(capsys: pytest.CaptureFixture[str]) -> None:
    pool = FakePool(acquire_error=TimeoutError())
    with _account_client(pool) as client:
        capsys.readouterr()
        response = client.get(f"/api/accounts/{ACCOUNT_ID}", headers={"X-Run-Id": "not-a-run-id"})
    assert response.status_code == 503
    failed = [e for e in _events(capsys.readouterr().out) if e["event_type"] == "db.failed"]
    assert failed and failed[0]["run_id"] is None


def test_valid_run_id_is_stamped_on_events(capsys: pytest.CaptureFixture[str]) -> None:
    with _account_client(FakePool(acquire_error=TimeoutError())) as client:
        capsys.readouterr()
        client.get(f"/api/accounts/{ACCOUNT_ID}", headers={"X-Run-Id": "r-20261104T010203Z-abcd"})
    failed = [e for e in _events(capsys.readouterr().out) if e["event_type"] == "db.failed"]
    assert failed[0]["run_id"] == "r-20261104T010203Z-abcd"


@pytest.mark.parametrize(
    ("error", "status", "code"),
    [
        (TimeoutError(), 503, "DB_UNAVAILABLE"),
        (pg.QueryCanceledError("statement timeout"), 503, "DB_UNAVAILABLE"),
        (pg.UndefinedColumnError("bug"), 500, "INTERNAL_ERROR"),
    ],
)
def test_a2_database_errors(error: BaseException, status: int, code: str) -> None:
    with _account_client(FakePool(FakeConn(error=error))) as client:
        response = client.get(f"/api/accounts/{ACCOUNT_ID}")
    assert response.status_code == status
    assert response.json()["error"]["code"] == code


def test_a2_bad_uuid_is_validation_error_with_request_id() -> None:
    request_id = str(uuid.uuid4())
    with _account_client(FakePool()) as client:
        response = client.get("/api/accounts/not-a-uuid", headers={"X-Request-Id": request_id})
    assert response.status_code == 422
    assert response.json()["error"]["code"] == "VALIDATION_ERROR"
    assert response.json()["error"]["request_id"] == request_id


def test_unhandled_exception_is_500_envelope(monkeypatch: pytest.MonkeyPatch) -> None:
    from wallet_services.account import app as account_module

    def explode(*_args: object) -> None:
        raise RuntimeError("unexpected")

    # Raised after the database read, outside its error mapping, so only the middleware can answer.
    monkeypatch.setattr(account_module, "account_response", explode)
    request_id = str(uuid.uuid4())
    pool = FakePool(FakeConn(row=ROW))
    with TestClient(create_account_app(SETTINGS, pool_factory=factory(pool)), raise_server_exceptions=False) as client:
        response = client.get(f"/api/accounts/{ACCOUNT_ID}", headers={"X-Request-Id": request_id})
    assert response.status_code == 500
    assert response.json()["error"] == {
        "code": "INTERNAL_ERROR", "message": "Internal error.", "retryable": False, "request_id": request_id,
    }


# ---- S1, /healthz, /metrics -------------------------------------------------------------------


@pytest.mark.parametrize(("in_recovery", "role"), [(False, "primary"), (True, "replica")])
def test_s1_reports_the_role(in_recovery: bool, role: str) -> None:
    with _account_client(FakePool(FakeConn(value=in_recovery))) as client:
        response = client.get("/api/status/account")
    assert response.status_code == 200
    body = response.json()
    assert (body["service"], body["db_reachable"], body["db_role"]) == ("account", True, role)
    assert isinstance(body["latency_ms"], int) and body["latency_ms"] >= 0


def test_s1_database_down_is_still_200(capsys: pytest.CaptureFixture[str]) -> None:
    with _account_client(FakePool(acquire_error=ConnectionRefusedError())) as client:
        capsys.readouterr()
        response = client.get("/api/status/account")
    assert response.status_code == 200
    body = response.json()
    assert (body["db_reachable"], body["db_role"], body["latency_ms"]) == (False, "unknown", None)
    assert [e["event_type"] for e in _events(capsys.readouterr().out)] == ["db.failed"]


def test_each_service_serves_only_its_own_s1_path() -> None:
    with _account_client(FakePool(FakeConn(value=False))) as client:
        assert client.get("/api/status/transaction").status_code == 404
    with TestClient(create_transaction_app(SETTINGS, pool_factory=factory(FakePool(FakeConn(value=False))))) as client:
        assert client.get("/api/status/transaction").json()["service"] == "transaction"
        assert client.get("/api/status/account").status_code == 404


def test_healthz_never_touches_the_database() -> None:
    pool = FakePool(acquire_error=AssertionError("must not acquire"))
    with _account_client(pool) as client:
        assert client.get("/healthz").status_code == 200
    assert pool.acquire_timeouts == []


def test_metrics_endpoint_lists_the_counters() -> None:
    with _account_client(FakePool(FakeConn(row=ROW))) as client:
        client.get(f"/api/accounts/{ACCOUNT_ID}")
        text = client.get("/metrics").text
    assert 'wallet_requests_total{route="/api/accounts/{account_id}",status="200"}' in text
    for name in ("wallet_request_seconds_bucket", "wallet_db_errors_total", "wallet_upstream_errors_total", "wallet_events_dropped_total"):
        assert name in text
    assert str(ACCOUNT_ID) not in text  # no labels with IDs


def test_lifespan_emits_start_and_stop_and_closes_the_pool(capsys: pytest.CaptureFixture[str]) -> None:
    pool = FakePool()
    with _account_client(pool):
        pass
    assert [e["event_type"] for e in _events(capsys.readouterr().out, lifecycle=True)] == ["service.started", "service.stopping"]
    assert pool.closed


# ---- T1 before the database ---------------------------------------------------------------------


def _transfer_body(**overrides: object) -> dict[str, object]:
    return {
        "id": str(uuid.uuid4()), "from_account_id": str(uuid.uuid4()), "to_account_id": str(uuid.uuid4()),
        "amount": "10.00", **overrides,
    }


def _transaction_client(pool: FakePool, handler: object) -> TestClient:
    app = create_transaction_app(
        SETTINGS, pool_factory=factory(pool), transport=httpx2.MockTransport(handler)  # type: ignore[arg-type]
    )
    return TestClient(app)


def _never(_request: httpx2.Request) -> httpx2.Response:
    raise AssertionError("no upstream call expected")


def test_t1_same_account_is_422_without_io() -> None:
    pool = FakePool(acquire_error=AssertionError("no database call expected"))
    same = str(uuid.uuid4())
    with _transaction_client(pool, _never) as client:
        response = client.post("/api/transfers", json=_transfer_body(from_account_id=same, to_account_id=same))
    assert response.status_code == 422
    assert response.json()["error"]["code"] == "SAME_ACCOUNT"
    assert pool.acquire_timeouts == []


def test_t1_json_number_amount_is_validation_error() -> None:
    with _transaction_client(FakePool(), _never) as client:
        response = client.post("/api/transfers", json=_transfer_body(amount=10))
    assert response.status_code == 422
    assert response.json()["error"]["code"] == "VALIDATION_ERROR"


def test_t1_unknown_account_is_404_and_rejected_event(capsys: pytest.CaptureFixture[str]) -> None:
    pool = FakePool(acquire_error=AssertionError("no database call expected"))
    with _transaction_client(pool, lambda _r: httpx2.Response(404, json={})) as client:
        capsys.readouterr()
        response = client.post("/api/transfers", json=_transfer_body())
    assert response.status_code == 404
    assert response.json()["error"]["code"] == "ACCOUNT_NOT_FOUND"
    events = _events(capsys.readouterr().out)
    assert [(e["event_type"], e["attrs"]) for e in events] == [("transfer.rejected", {"code": "ACCOUNT_NOT_FOUND"})]


def test_t1_upstream_failure_is_503_and_failed_event(capsys: pytest.CaptureFixture[str]) -> None:
    request_id = str(uuid.uuid4())
    with _transaction_client(FakePool(), lambda _r: httpx2.Response(503, json={})) as client:
        capsys.readouterr()
        response = client.post("/api/transfers", json=_transfer_body(), headers={"X-Request-Id": request_id})
    assert response.status_code == 503
    assert response.json()["error"]["code"] == "UPSTREAM_UNAVAILABLE"
    assert response.json()["error"]["request_id"] == request_id
    events = _events(capsys.readouterr().out)
    failed = [e for e in events if e["event_type"] == "transfer.failed"]
    assert failed[0]["attrs"]["phase"] == "existence_check"
    assert failed[0]["attrs"]["code"] == "UPSTREAM_UNAVAILABLE"
    assert all(e["request_id"] == request_id for e in events)


# ---- failure event attributes (D186) ----------------------------------------------------------

POOL_KEYS = {"pool_size", "pool_idle", "pool_max"}


@pytest.mark.parametrize(
    ("pool", "phase"),
    [(FakePool(acquire_error=TimeoutError(), size=10, idle=0), "acquire"),
     (FakePool(FakeConn(error=pg.QueryCanceledError("x")), size=2, idle=2), "query")],
)
def test_a2_db_failed_carries_phase_and_pool_sizes(pool: FakePool, phase: str, capsys: pytest.CaptureFixture[str]) -> None:
    with _account_client(pool) as client:
        capsys.readouterr()
        client.get(f"/api/accounts/{ACCOUNT_ID}")
    (event,) = [e for e in _events(capsys.readouterr().out) if e["event_type"] == "db.failed"]
    assert set(event["attrs"]) == {"route", "code", "phase", "exception", "sqlstate"} | POOL_KEYS
    assert (event["attrs"]["route"], event["attrs"]["phase"]) == ("a2", phase)
    assert event["attrs"]["pool_max"] == 10
    assert pool.held == 0


def test_s1_db_failed_carries_phase_and_pool_sizes(capsys: pytest.CaptureFixture[str]) -> None:
    pool = FakePool(acquire_error=ConnectionRefusedError(), size=0, idle=0)
    with _account_client(pool) as client:
        capsys.readouterr()
        assert client.get("/api/status/account").json()["db_reachable"] is False
    (event,) = [e for e in _events(capsys.readouterr().out) if e["event_type"] == "db.failed"]
    assert event["attrs"]["route"] == "s1"
    assert {k: event["attrs"][k] for k in ("phase", *sorted(POOL_KEYS))} == {
        "phase": "acquire", "pool_idle": 0, "pool_max": 10, "pool_size": 0,
    }


def test_s1_and_a2_release_their_connection() -> None:
    pool = FakePool(FakeConn(row=ROW, value=False))
    with _account_client(pool) as client:
        client.get("/api/status/account")
        client.get(f"/api/accounts/{ACCOUNT_ID}")
    assert (pool.released, pool.held) == (2, 0)


def _accounts_exist(request: httpx2.Request) -> httpx2.Response:
    account_id = request.url.path.rsplit("/", 1)[1]
    return httpx2.Response(200, json={**ROW, "id": account_id, "balance": "10000.0000",
                                      "created_at": AT.isoformat(), "updated_at": AT.isoformat()})


def test_t1_rejection_in_the_transaction_has_no_phase(capsys: pytest.CaptureFixture[str]) -> None:
    from tests.unit.test_run_transfer import HIGH, LOW, ScriptedConn

    pool = FakePool(ScriptedConn(balance="1.0000"))
    with _transaction_client(pool, _accounts_exist) as client:
        capsys.readouterr()
        response = client.post("/api/transfers", json=_transfer_body(from_account_id=str(HIGH), to_account_id=str(LOW)))
    assert response.json()["error"]["code"] == "INSUFFICIENT_FUNDS"
    events = _events(capsys.readouterr().out)
    assert [(e["event_type"], e["attrs"]) for e in events] == [("transfer.rejected", {"code": "INSUFFICIENT_FUNDS"})]


def test_t1_db_failure_event_has_phase_and_pool_sizes(capsys: pytest.CaptureFixture[str]) -> None:
    pool = FakePool(acquire_error=TimeoutError(), size=10, idle=0)
    with _transaction_client(pool, _accounts_exist) as client:
        capsys.readouterr()
        assert client.post("/api/transfers", json=_transfer_body()).status_code == 503
    (event,) = [e for e in _events(capsys.readouterr().out) if e["event_type"] == "transfer.failed"]
    assert event["attrs"] == {
        "code": "DB_UNAVAILABLE", "phase": "acquire", "exception": "TimeoutError", "sqlstate": None,
        "pool_size": 10, "pool_idle": 0, "pool_max": 10,
    }


def test_t1_existence_check_failure_has_null_pool_sizes(capsys: pytest.CaptureFixture[str]) -> None:
    # One event shape for transfer.failed: the pool keys are always there, null when the pool was not involved.
    with _transaction_client(FakePool(), lambda _r: httpx2.Response(503, json={})) as client:
        capsys.readouterr()
        client.post("/api/transfers", json=_transfer_body())
    (event,) = [e for e in _events(capsys.readouterr().out) if e["event_type"] == "transfer.failed"]
    assert {k: event["attrs"][k] for k in ("phase", "pool_size", "pool_idle", "pool_max")} == {
        "phase": "existence_check", "pool_size": None, "pool_idle": None, "pool_max": None,
    }
