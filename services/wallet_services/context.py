"""Per-request run ID and request ID, held in context variables (D149, D150)."""

import uuid
from collections.abc import Iterator
from contextlib import contextmanager
from contextvars import ContextVar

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
