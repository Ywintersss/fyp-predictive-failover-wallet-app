import pytest
from pydantic import ValidationError

from wallet_contract.errors import RETRYABLE, ErrorCode, ErrorEnvelope, make_error
from wallet_contract.responses import error_responses

EXPECTED_CODES = {
    "VALIDATION_ERROR",
    "SAME_ACCOUNT",
    "CURRENCY_MISMATCH",
    "INSUFFICIENT_FUNDS",
    "ACCOUNT_NOT_FOUND",
    "TRANSACTION_NOT_FOUND",
    "IDEMPOTENCY_CONFLICT",
    "DB_UNAVAILABLE",
    "UPSTREAM_UNAVAILABLE",
    "INTERNAL_ERROR",
}


def test_error_codes_match_screens_2_2_plus_cc_004() -> None:
    assert {c.value for c in ErrorCode} == EXPECTED_CODES


def test_every_code_has_a_retryable_flag() -> None:
    assert set(RETRYABLE) == set(ErrorCode)
    assert RETRYABLE[ErrorCode.DB_UNAVAILABLE] is True
    assert RETRYABLE[ErrorCode.UPSTREAM_UNAVAILABLE] is True
    assert RETRYABLE[ErrorCode.INSUFFICIENT_FUNDS] is False


def test_make_error_produces_the_envelope_shape() -> None:
    body = make_error(ErrorCode.DB_UNAVAILABLE, "Database unavailable.", request_id="req-1")
    assert body.model_dump(mode="json") == {
        "error": {
            "code": "DB_UNAVAILABLE",
            "message": "Database unavailable.",
            "retryable": True,
            "request_id": "req-1",
        }
    }


def test_make_error_generates_a_request_id_when_missing() -> None:
    body = make_error(ErrorCode.INTERNAL_ERROR, "x")
    assert len(body.error.request_id) == 32


def test_envelope_rejects_unknown_codes() -> None:
    with pytest.raises(ValidationError):
        ErrorEnvelope.model_validate(
            {"error": {"code": "NOPE", "message": "", "retryable": False, "request_id": "r"}}
        )


def test_error_responses_always_adds_500_and_lists_codes() -> None:
    responses = error_responses({503: [ErrorCode.DB_UNAVAILABLE, ErrorCode.UPSTREAM_UNAVAILABLE]})
    assert set(responses) == {503, 500}
    assert responses[503]["model"] is ErrorEnvelope
    assert "DB_UNAVAILABLE, UPSTREAM_UNAVAILABLE" in responses[503]["description"]
    assert "INTERNAL_ERROR" in responses[500]["description"]
