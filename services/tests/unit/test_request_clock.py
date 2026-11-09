"""D188: the request clock stops when the last body chunk is sent, not when the app returns (brief 4.5)."""

import asyncio
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import BackgroundTasks, FastAPI
from fastapi.testclient import TestClient
from prometheus_client import REGISTRY
from wallet_contract.models.status import ServiceName

from wallet_services.common import base_app


@asynccontextmanager
async def _no_lifespan(_app: FastAPI) -> AsyncIterator[None]:
    yield


def _sample(name: str, route: str, **labels: str) -> float:
    return REGISTRY.get_sample_value(name, {"route": route, **labels}) or 0.0


def _app() -> FastAPI:
    app = base_app(ServiceName.ACCOUNT, _no_lifespan)

    async def slow_task() -> None:
        await asyncio.sleep(1.0)

    @app.get("/clock-test/background")
    async def with_background(tasks: BackgroundTasks) -> dict[str, str]:
        tasks.add_task(slow_task)
        return {"ok": "yes"}

    @app.get("/clock-test/boom")
    async def boom() -> dict[str, str]:
        raise RuntimeError("before any response")

    return app


def test_a_background_task_is_not_in_the_request_time() -> None:
    route = "/clock-test/background"
    before_sum = _sample("wallet_request_seconds_sum", route)
    before_count = _sample("wallet_request_seconds_count", route)
    with TestClient(_app()) as client:
        assert client.get(route).status_code == 200  # TestClient returns after the task ran
    assert _sample("wallet_request_seconds_count", route) == before_count + 1
    assert _sample("wallet_request_seconds_sum", route) - before_sum < 0.5
    assert _sample("wallet_requests_total", route, status="200") >= 1


def test_an_exception_before_any_body_still_records_the_request() -> None:
    route = "/clock-test/boom"
    before = _sample("wallet_request_seconds_count", route)
    with TestClient(_app(), raise_server_exceptions=False) as client:
        assert client.get(route).status_code == 500
    assert _sample("wallet_request_seconds_count", route) == before + 1
    assert _sample("wallet_requests_total", route, status="500") >= 1


def test_the_request_is_counted_before_its_background_task_runs() -> None:
    route = "/clock-test/counted"
    seen_in_task: list[float] = []
    app = base_app(ServiceName.ACCOUNT, _no_lifespan)

    async def task() -> None:
        seen_in_task.append(_sample("wallet_request_seconds_count", route))

    @app.get(route)
    async def counted(tasks: BackgroundTasks) -> dict[str, str]:
        tasks.add_task(task)
        return {"ok": "yes"}

    before = _sample("wallet_request_seconds_count", route)
    with TestClient(app) as client:
        client.get(route)
    assert seen_in_task == [before + 1]
    assert _sample("wallet_request_seconds_count", route) == before + 1  # recorded once, not again in finally
