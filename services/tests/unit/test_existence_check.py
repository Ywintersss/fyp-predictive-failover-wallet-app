import asyncio
import json
import time
import uuid
from collections.abc import Callable

import httpx2
import pytest
from prometheus_client import REGISTRY

from wallet_services import context
from wallet_services.errors import ApiError
from wallet_services.http import make_client
from wallet_services.transaction.logic import check_accounts

A = uuid.UUID("00000000-0000-4000-8000-00000000000a")
B = uuid.UUID("00000000-0000-4000-8000-00000000000b")
ACCOUNT_URL = "http://account.test"

Handler = Callable[[httpx2.Request], httpx2.Response]


def _account(account_id: str) -> dict[str, str]:
    return {
        "id": account_id, "owner_name": "x", "currency": "MYR", "balance": "1.0000",
        "created_at": "2026-01-01T00:00:01Z", "updated_at": "2026-01-01T00:00:01Z",
    }


def _client(handler: Handler) -> httpx2.AsyncClient:
    return make_client(ACCOUNT_URL, transport=httpx2.MockTransport(handler))


def _by_id(responses: dict[uuid.UUID, object]) -> Handler:
    def handler(request: httpx2.Request) -> httpx2.Response:
        account_id = uuid.UUID(request.url.path.rsplit("/", 1)[1])
        outcome = responses[account_id]
        if isinstance(outcome, Exception):
            raise outcome
        if outcome == 200:
            return httpx2.Response(200, json=_account(str(account_id)))
        return httpx2.Response(int(outcome), json={"error": {}})  # type: ignore[arg-type]

    return handler


async def _check(handler: Handler) -> None:
    async with _client(handler) as client:
        await check_accounts(client, A, B)


async def test_both_found_passes() -> None:
    await _check(_by_id({A: 200, B: 200}))


@pytest.mark.parametrize("responses", [{A: 404, B: 200}, {A: 200, B: 404}, {A: 404, B: 503}, {A: httpx2.ReadTimeout("t"), B: 404}])
async def test_404_on_either_side_wins(responses: dict[uuid.UUID, object]) -> None:
    with pytest.raises(ApiError) as caught:
        await _check(_by_id(responses))
    assert (caught.value.status, caught.value.code) == (404, "ACCOUNT_NOT_FOUND")


@pytest.mark.parametrize(
    ("responses", "reason"),
    [
        ({A: 503, B: 200}, "status_503"),
        ({A: 200, B: 500}, "status_500"),
        ({A: httpx2.ReadTimeout("t"), B: 200}, "timeout"),
        ({A: httpx2.ConnectTimeout("t"), B: 200}, "timeout"),
        ({A: 200, B: httpx2.ConnectError("refused")}, "connect"),
    ],
)
async def test_upstream_failures_are_503(responses: dict[uuid.UUID, object], reason: str, capsys: pytest.CaptureFixture[str]) -> None:
    before = REGISTRY.get_sample_value("wallet_upstream_errors_total", {"reason": reason}) or 0.0
    with pytest.raises(ApiError) as caught:
        await _check(_by_id(responses))
    assert (caught.value.status, caught.value.code) == (503, "UPSTREAM_UNAVAILABLE")
    assert REGISTRY.get_sample_value("wallet_upstream_errors_total", {"reason": reason}) == before + 1
    events = [json.loads(line) for line in capsys.readouterr().out.splitlines()]
    assert [e["event_type"] for e in events] == ["upstream.failed"]
    assert events[0]["attrs"]["reason"] == reason


async def test_a_200_with_a_bad_body_is_upstream_failure() -> None:
    def handler(_request: httpx2.Request) -> httpx2.Response:
        return httpx2.Response(200, text="not json")

    with pytest.raises(ApiError) as caught:
        await _check(handler)
    assert caught.value.code == "UPSTREAM_UNAVAILABLE"


async def test_both_calls_are_in_flight_at_once() -> None:
    async def slow(request: httpx2.Request) -> httpx2.Response:
        await asyncio.sleep(1.5)
        return httpx2.Response(200, json=_account(request.url.path.rsplit("/", 1)[1]))

    started = time.monotonic()
    await _check(slow)  # type: ignore[arg-type]
    assert time.monotonic() - started < 2.5


async def test_both_ids_are_forwarded() -> None:
    seen: list[httpx2.Request] = []

    def handler(request: httpx2.Request) -> httpx2.Response:
        seen.append(request)
        return httpx2.Response(200, json=_account(request.url.path.rsplit("/", 1)[1]))

    request_id = uuid.uuid4()
    with context.request_scope(request_id=request_id, run_id="r-20261104T010203Z-abcd"):
        await _check(handler)
    assert len(seen) == 2
    assert {r.url.path for r in seen} == {f"/api/accounts/{A}", f"/api/accounts/{B}"}
    for request in seen:
        assert request.headers["X-Request-Id"] == str(request_id)
        assert request.headers["X-Run-Id"] == "r-20261104T010203Z-abcd"


async def test_no_run_id_header_outside_a_run() -> None:
    seen: list[httpx2.Request] = []

    def handler(request: httpx2.Request) -> httpx2.Response:
        seen.append(request)
        return httpx2.Response(200, json=_account(request.url.path.rsplit("/", 1)[1]))

    with context.request_scope(request_id=uuid.uuid4(), run_id=None):
        await _check(handler)
    assert all("X-Run-Id" not in r.headers for r in seen)


def test_client_settings_are_explicit() -> None:
    client = make_client(ACCOUNT_URL)
    assert client.timeout == httpx2.Timeout(2.0)
    assert client.trust_env is False
    transport = client._transport  # noqa: SLF001
    assert isinstance(transport, httpx2.AsyncHTTPTransport)
    assert transport._pool._retries == 0  # noqa: SLF001
