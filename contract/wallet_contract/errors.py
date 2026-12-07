"""Error envelope shared by every public endpoint."""

import uuid
from enum import StrEnum

from pydantic import BaseModel, Field


class ErrorCode(StrEnum):
    """Codes from SCREENS.md Section 2.2, plus TRANSACTION_NOT_FOUND and INTERNAL_ERROR (CC-004),
    plus the DEMO_* codes of the Experiment Control API (CC-128)."""

    VALIDATION_ERROR = "VALIDATION_ERROR"
    SAME_ACCOUNT = "SAME_ACCOUNT"
    CURRENCY_MISMATCH = "CURRENCY_MISMATCH"
    INSUFFICIENT_FUNDS = "INSUFFICIENT_FUNDS"
    ACCOUNT_NOT_FOUND = "ACCOUNT_NOT_FOUND"
    TRANSACTION_NOT_FOUND = "TRANSACTION_NOT_FOUND"
    IDEMPOTENCY_CONFLICT = "IDEMPOTENCY_CONFLICT"
    DB_UNAVAILABLE = "DB_UNAVAILABLE"
    UPSTREAM_UNAVAILABLE = "UPSTREAM_UNAVAILABLE"
    INTERNAL_ERROR = "INTERNAL_ERROR"
    # Experiment Control API, /api/demo/* (ruling of 7 Dec 2026; plan v1.1 Section 5.2).
    DEMO_BUSY = "DEMO_BUSY"
    DEMO_BAD_KEY = "DEMO_BAD_KEY"
    DEMO_WRONG_PHASE = "DEMO_WRONG_PHASE"
    DEMO_NOT_RUNNING = "DEMO_NOT_RUNNING"
    DEMO_BLOCKED = "DEMO_BLOCKED"
    DEMO_RATE_LIMITED = "DEMO_RATE_LIMITED"


# "retryable" tells a person that trying again later may work. It never
# licenses an automatic retry: nothing in any layer retries by itself.
RETRYABLE: dict[ErrorCode, bool] = {
    ErrorCode.VALIDATION_ERROR: False,
    ErrorCode.SAME_ACCOUNT: False,
    ErrorCode.CURRENCY_MISMATCH: False,
    ErrorCode.INSUFFICIENT_FUNDS: False,
    ErrorCode.ACCOUNT_NOT_FOUND: False,
    ErrorCode.TRANSACTION_NOT_FOUND: False,
    ErrorCode.IDEMPOTENCY_CONFLICT: False,
    ErrorCode.DB_UNAVAILABLE: True,
    ErrorCode.UPSTREAM_UNAVAILABLE: True,
    ErrorCode.INTERNAL_ERROR: False,
    ErrorCode.DEMO_BUSY: True,
    ErrorCode.DEMO_BAD_KEY: False,
    ErrorCode.DEMO_WRONG_PHASE: False,
    ErrorCode.DEMO_NOT_RUNNING: False,
    ErrorCode.DEMO_BLOCKED: True,
    ErrorCode.DEMO_RATE_LIMITED: True,
}


class ErrorBody(BaseModel):
    code: ErrorCode
    message: str = Field(description="Human-readable summary. Not for display without mapping.")
    retryable: bool = Field(description="True when a manual retry later may succeed. Never retry automatically.")
    request_id: str = Field(description="Correlates the response with server logs.")


class ErrorEnvelope(BaseModel):
    error: ErrorBody


def make_error(code: ErrorCode, message: str, request_id: str | None = None) -> ErrorEnvelope:
    """Build an envelope with the standard retryable flag for the code."""
    return ErrorEnvelope(
        error=ErrorBody(
            code=code,
            message=message,
            retryable=RETRYABLE[code],
            # Canonical hyphenated UUID, the one request ID format system-wide (decided 2 Nov 2026).
            request_id=request_id or str(uuid.uuid4()),
        )
    )
