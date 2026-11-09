"""Per-request run ID and request ID, held in context variables, and the middleware that sets them (D149, D150)."""

import time
import uuid
from collections.abc import Iterator
from contextlib import contextmanager
from contextvars import ContextVar
from typing import Any

from starlette.datastructures import Headers
from starlette.types import ASGIApp, Message, Receive, Scope, Send
from wallet_contract.events import REQUEST_ID_HEADER, RUN_ID_HEADER, request_id_from_header, run_id_from_header

_request_id: ContextVar[uuid.UUID | None] = ContextVar("wallet_request_id", default=None)
_run_id: ContextVar[str | None] = ContextVar("wallet_run_id", default=None)


def current_request_id() -> uuid.UUID | None:
    return _request_id.get()


def current_run_id() -> str | None:
    return _run_id.get()


@contextmanager
def request_scope(*, request_id: uuid.UUID | None, run_id: str | None) -> Iterator[None]:
    """Set both IDs for the duration of a request and restore the previous values afterwards."""
    request_token = _request_id.set(request_id)
    run_token = _run_id.set(run_id)
    try:
        yield
    finally:
        _run_id.reset(run_token)
        _request_id.reset(request_token)


def forward_headers() -> dict[str, str]:
    """Headers for an onward call: the same request ID, and the run ID when there is one."""
    headers: dict[str, str] = {}
    request_id = current_request_id()
    if request_id is not None:
        headers[REQUEST_ID_HEADER] = str(request_id)
    run_id = current_run_id()
    if run_id is not None:
        headers[RUN_ID_HEADER] = run_id
    return headers


def _route_label(scope: Scope) -> str:
    route: Any = scope.get("route")
    return getattr(route, "path", None) or "unmatched"


class RequestContextMiddleware:
    """Sets the IDs, records request metrics, and answers any unhandled exception with a 500 envelope.

    It sits inside Starlette's ServerErrorMiddleware, so the envelope still carries the request ID.
    """

    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return
        # Imported here to avoid an import cycle (errors and events import this module).
        from wallet_contract.errors import ErrorCode

        from wallet_services.errors import envelope_response
        from wallet_services.events import emit
        from wallet_services.metrics import REQUEST_SECONDS, REQUESTS

        headers = Headers(scope=scope)
        # The helpers never raise: a malformed header becomes None, never a failed request.
        request_id = request_id_from_header(headers.get(REQUEST_ID_HEADER)) or uuid.uuid4()
        run_id = run_id_from_header(headers.get(RUN_ID_HEADER))
        state: dict[str, Any] = {"status": 500, "started": False, "recorded": False}
        started_at = time.perf_counter()

        def record() -> None:
            """Count the request and its duration once, with the end time of the moment it is called."""
            if state["recorded"]:
                return
            state["recorded"] = True
            route = _route_label(scope)
            REQUESTS.labels(route=route, status=str(state["status"])).inc()
            REQUEST_SECONDS.labels(route=route).observe(time.perf_counter() - started_at)

        async def send_wrapper(message: Message) -> None:
            if message["type"] == "http.response.start":
                state["status"] = message["status"]
                state["started"] = True
            await send(message)
            # D188: the request ends when its last body chunk is sent. Background tasks (N1) run after
            # this point, inside the app call, and must not count towards the request's time.
            if message["type"] == "http.response.body" and not message.get("more_body", False):
                record()

        with request_scope(request_id=request_id, run_id=run_id):
            try:
                await self.app(scope, receive, send_wrapper)
            except Exception as exc:
                if state["started"]:
                    raise
                emit("request.failed", exception=type(exc).__name__)
                await envelope_response(500, ErrorCode.INTERNAL_ERROR)(scope, receive, send_wrapper)
            finally:
                # No body was sent (the response never finished): the clock stops here, as before.
                record()
