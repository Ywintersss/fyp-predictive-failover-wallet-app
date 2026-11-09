"""Error envelopes for every handled error (brief C1, item 4; D150)."""

from typing import Final

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from wallet_contract.errors import ErrorCode, make_error

from wallet_services import context

MESSAGES: Final = {
    ErrorCode.DB_UNAVAILABLE: "The database is unavailable.",
    ErrorCode.INTERNAL_ERROR: "Internal error.",
    ErrorCode.UPSTREAM_UNAVAILABLE: "The account check could not run.",
    ErrorCode.ACCOUNT_NOT_FOUND: "Account not found.",
    ErrorCode.SAME_ACCOUNT: "Sender and receiver are the same account.",
    ErrorCode.CURRENCY_MISMATCH: "The two accounts use different currencies.",
    ErrorCode.INSUFFICIENT_FUNDS: "Not enough money in the sending account.",
    ErrorCode.IDEMPOTENCY_CONFLICT: "This ID was already used with a different payload.",
}


class ApiError(Exception):
    """An error answered with an envelope. `phase`, `cause` and `pool` feed the failure events (D186)."""

    def __init__(
        self,
        status: int,
        code: ErrorCode,
        *,
        phase: str | None = None,
        cause: BaseException | None = None,
        pool: dict[str, int | None] | None = None,
    ) -> None:
        super().__init__(code.value)
        self.status = status
        self.code = code
        self.phase = phase
        self.cause = cause
        self.pool = pool


def envelope_response(status: int, code: ErrorCode, message: str | None = None) -> JSONResponse:
    """The envelope with the request's own ID (set by the middleware for every request)."""
    request_id = context.current_request_id()
    envelope = make_error(code, message or MESSAGES.get(code, code.value), str(request_id) if request_id else None)
    return JSONResponse(status_code=status, content=envelope.model_dump(mode="json"))


async def _api_error(_request: Request, exc: Exception) -> JSONResponse:
    assert isinstance(exc, ApiError)
    return envelope_response(exc.status, exc.code)


async def _validation_error(_request: Request, exc: Exception) -> JSONResponse:
    assert isinstance(exc, RequestValidationError)
    # Same message shape as the contract stub's handler, plus the request ID.
    message = "; ".join(f"{'.'.join(str(part) for part in err['loc'])}: {err['msg']}" for err in exc.errors())
    return envelope_response(422, ErrorCode.VALIDATION_ERROR, message or "Request validation failed.")


def install_handlers(app: FastAPI) -> None:
    app.add_exception_handler(ApiError, _api_error)
    app.add_exception_handler(RequestValidationError, _validation_error)
