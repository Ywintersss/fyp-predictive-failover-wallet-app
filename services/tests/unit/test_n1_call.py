"""The Transaction Service's N1 call after a new transfer (D187, brief 4.8 and 5.1 items 3 and 4)."""

import asyncio
import json
import threading
import time
import uuid
from collections.abc import Callable, Iterator
from contextlib import contextmanager
from datetime import UTC, datetime
from decimal import Decimal
from typing import Any

import httpx2
import pytest
import uvicorn
from fastapi import BackgroundTasks, FastAPI
from fastapi.testclient import TestClient
from prometheus_client import REGISTRY

from tests.unit.fakes import SETTINGS, FakePool, factory
from tests.unit.test_run_transfer import HIGH, LOW, ScriptedConn
from wallet_services.transaction.app import create_app

AT = datetime(2026, 1, 1, tzinfo=UTC)
RUN_ID = "r-20261109T010203Z-abcd"


def _account_ok(request: httpx2.Request) -> httpx2.Response:
    account_id = request.url.path.rsplit("/", 1)[1]
    return httpx2.Response(200, json={"id": account_id, "owner_name": "Someone", "currency": "MYR",
                                      "balance": "100.0000", "created_at": AT.isoformat(), "updated_at": AT.isoformat()})


class Recorder:
    """A stub N1 target. `answer` decides each reply; every request is kept."""

    def __init__(self, answer: Callable[[httpx2.Request], httpx2.Response] | None = None) -> None:
        self.requests: list[httpx2.Request] = []
        self.answer = answer or (lambda _r: httpx2.Response(204))

    def __call__(self, request: httpx2.Request) -> httpx2.Response:
        self.requests.append(request)
        return self.answer(request)


def _app(n1: Any, conn: ScriptedConn | None = None) -> FastAPI:
    return create_app(
        SETTINGS, pool_factory=factory(FakePool(conn or ScriptedConn())),
        transport=httpx2.MockTransport(_account_ok), notification_transport=httpx2.MockTransport(n1),
    )


def _body(transfer_id: uuid.UUID | None = None, amount: str = "12.34") -> dict[str, str]:
    return {"id": str(transfer_id or uuid.uuid4()), "from_account_id": str(HIGH), "to_account_id": str(LOW), "amount": amount}


def _dropped(reason: str) -> float:
    return REGISTRY.get_sample_value("notifications_dropped_total", {"reason": reason}) or 0.0


def _events(out: str, event_type: str) -> list[dict[str, Any]]:
    lines = [json.loads(line) for line in out.splitlines() if line.startswith("{")]
    return [line for line in lines if line["event_type"] == event_type]


# ---- when N1 is sent ------------------------------------------------------------------------


def test_n1_is_sent_once_after_a_new_201_for_the_receiver_with_both_headers() -> None:
    n1 = Recorder()
    request_id = str(uuid.uuid4())
    with TestClient(_app(n1)) as client:
        response = client.post("/api/transfers", json=_body(amount="12.3"),
                               headers={"X-Request-Id": request_id, "X-Run-Id": RUN_ID})
    assert response.status_code == 201
    (sent,) = n1.requests
    assert (sent.method, sent.url.path, str(sent.url).startswith("http://notification.test")) == (
        "POST", "/internal/notifications", True)
    assert json.loads(sent.content) == {
        "transaction_id": response.json()["id"], "account_id": str(LOW),
        "message": "Received RM 12.30", "amount": "12.3000",
    }
    assert (sent.headers["X-Request-Id"], sent.headers["X-Run-Id"]) == (request_id, RUN_ID)


def test_the_message_formats_the_decimal_never_a_float() -> None:
    from wallet_services.transaction.notify import message_for

    assert message_for(Decimal("0.1")) == "Received RM 0.10"
    assert message_for(Decimal("999999999999999.99")) == "Received RM 999999999999999.99"


def test_n1_is_not_sent_for_a_200_repeat() -> None:
    class RepeatConn(ScriptedConn):
        async def fetchrow(self, query: str, *args: Any) -> Any:
            if query.split()[0] == "SELECT" and "FOR UPDATE" not in query:
                self.statements.append("SELECT:stored")
                return {"id": args[0], "kind": "transfer", "from_account_id": HIGH, "to_account_id": LOW,
                        "amount": Decimal("12.34"), "reference": None, "from_balance_after": Decimal("1"), "created_at": AT}
            return await super().fetchrow(query, *args)

    n1 = Recorder()
    with TestClient(_app(n1, RepeatConn())) as client:
        assert client.post("/api/transfers", json=_body()).status_code == 200
    assert n1.requests == []


@pytest.mark.parametrize(
    ("conn", "status"),
    [(ScriptedConn(balance="1.0000"), 422), (ScriptedConn(fail_on="UPDATE", error=ConnectionResetError()), 503)],
    ids=["rejected", "failed"],
)
def test_n1_is_not_sent_after_an_error(conn: ScriptedConn, status: int) -> None:
    n1 = Recorder()
    with TestClient(_app(n1, conn)) as client:
        assert client.post("/api/transfers", json=_body()).status_code == status
    assert n1.requests == []


# ---- failures never raise and are counted --------------------------------------------------


def _raise(exc: BaseException) -> Callable[[httpx2.Request], httpx2.Response]:
    def answer(_request: httpx2.Request) -> httpx2.Response:
        raise exc

    return answer


@pytest.mark.parametrize(
    ("answer", "reason", "exception", "status"),
    [
        (_raise(httpx2.ReadTimeout("slow")), "timeout", "ReadTimeout", None),
        (_raise(httpx2.ConnectTimeout("slow connect")), "timeout", "ConnectTimeout", None),
        (_raise(httpx2.ConnectError("refused")), "connect", "ConnectError", None),
        (lambda _r: httpx2.Response(500, json={}), "status", None, 500),
        (lambda _r: httpx2.Response(200, json={}), "status", None, 200),
        (_raise(RuntimeError("anything else")), "other", "RuntimeError", None),
    ],
    ids=["read-timeout", "connect-timeout", "connect", "status-500", "status-200", "other"],
)
def test_each_failure_counts_one_drop_and_the_transfer_is_still_201(
    answer: Callable[[httpx2.Request], httpx2.Response], reason: str, exception: str | None, status: int | None,
    capsys: pytest.CaptureFixture[str],
) -> None:
    before = _dropped(reason)
    with TestClient(_app(Recorder(answer))) as client:
        capsys.readouterr()
        response = client.post("/api/transfers", json=_body())
    assert response.status_code == 201
    assert _dropped(reason) == before + 1
    (event,) = _events(capsys.readouterr().out, "notification.dropped")
    assert event["attrs"] == {"reason": reason, "exception": exception, "status": status}
    assert event["request_id"] == response.headers.get("X-Request-Id", event["request_id"])


def test_no_drop_is_counted_on_204() -> None:
    before = sum(_dropped(r) for r in ("timeout", "connect", "status", "other"))
    with TestClient(_app(Recorder())) as client:
        client.post("/api/transfers", json=_body())
    assert sum(_dropped(r) for r in ("timeout", "connect", "status", "other")) == before


def test_the_notification_client_is_closed_on_shutdown() -> None:
    app = _app(Recorder())
    with TestClient(app):
        client = app.state.notifier
        assert client.timeout.connect == 2.0 and client.timeout.read == 2.0
    assert client.is_closed


# ---- the keep-alive guard (brief 4.8, item 5; 5.1, item 4) --------------------------------------


@contextmanager
def _serve(app: FastAPI) -> Iterator[str]:
    """Run `app` under uvicorn in a thread on 127.0.0.1, as the image runs it (h11, asyncio, one worker)."""
    config = uvicorn.Config(app, host="127.0.0.1", port=0, loop="asyncio", http="h11", lifespan="on",
                            access_log=False, log_level="critical")
    server = uvicorn.Server(config)
    thread = threading.Thread(target=server.run, daemon=True)
    thread.start()
    deadline = time.monotonic() + 10
    while not server.started:  # test harness readiness wait only
        if time.monotonic() > deadline or not thread.is_alive():
            raise RuntimeError("uvicorn did not start")
        time.sleep(0.02)
    port = server.servers[0].sockets[0].getsockname()[1]
    try:
        yield f"http://127.0.0.1:{port}"
    finally:
        server.should_exit = True
        thread.join(timeout=10)


def _two_requests_on_one_connection(url: str, first: str, second: str) -> tuple[int, Any]:
    """POST or GET `first`, then at once GET `second` on the same keep-alive connection.

    The second request is slow (0.6 s) and the first one's background task fails after 0.3 s,
    so the failure lands while the second request is in flight, as it would under the Load
    Generator. If the task raised, uvicorn would close the connection under it.
    """
    limits = httpx2.Limits(max_connections=1, max_keepalive_connections=1)
    with httpx2.Client(base_url=url, limits=limits, timeout=5.0, trust_env=False) as client:
        method, path = first.split(" ", 1)
        first_status = client.request(method, path, json=_body() if method == "POST" else None).status_code
        try:
            return first_status, client.get(second).status_code
        except httpx2.HTTPError as exc:
            return first_status, type(exc).__name__


async def _fail_after_a_moment(_request: httpx2.Request) -> httpx2.Response:
    await asyncio.sleep(0.3)
    raise RuntimeError("N1 target broken")


class SlowStatusConn(ScriptedConn):
    async def fetchval(self, _query: str, *_args: Any) -> bool:
        await asyncio.sleep(0.6)  # S1 in flight when the first request's N1 task fails
        return False


def test_a_failing_n1_never_breaks_the_next_request_on_the_connection() -> None:
    app = _app(Recorder(_fail_after_a_moment), SlowStatusConn())
    with _serve(app) as url:
        result = _two_requests_on_one_connection(url, "POST /api/transfers", "/api/status/transaction")
    assert result == (201, 200)


def test_control_a_raising_background_task_does_break_the_next_request() -> None:
    # The failure mode the guard above prevents, on the same harness (sandbox, brief 4.8, item 5).
    app = FastAPI()

    async def explode() -> None:
        await asyncio.sleep(0.3)
        raise RuntimeError("raised in a background task")

    @app.get("/raise")
    async def raise_later(tasks: BackgroundTasks) -> dict[str, str]:
        tasks.add_task(explode)
        return {"ok": "yes"}

    @app.get("/slow")
    async def slow() -> dict[str, str]:
        await asyncio.sleep(0.6)
        return {"ok": "yes"}

    with _serve(app) as url:
        first, second = _two_requests_on_one_connection(url, "GET /raise", "/slow")
    assert first == 200
    assert second == "RemoteProtocolError"  # "Server disconnected without sending a response"
