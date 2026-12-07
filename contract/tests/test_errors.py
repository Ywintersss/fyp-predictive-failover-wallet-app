import uuid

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
    "DEMO_BUSY",
    "DEMO_BAD_KEY",
    "DEMO_WRONG_PHASE",
    "DEMO_NOT_RUNNING",
    "DEMO_BLOCKED",
    "DEMO_RATE_LIMITED",
}


def test_error_codes_match_screens_2_2_plus_cc_004_and_demo() -> None:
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


def test_make_error_generates_a_canonical_request_id_when_missing() -> None:
    # One request ID format everywhere: the canonical hyphenated UUID (decided 2 Nov 2026).
    request_id = make_error(ErrorCode.INTERNAL_ERROR, "x").error.request_id
    assert len(request_id) == 36
    parsed = uuid.UUID(request_id)
    assert parsed.version == 4
    assert str(parsed) == request_id


def test_make_error_keeps_an_explicit_request_id_unchanged() -> None:
    given = "3F2B8C1E-4D5A-4E6F-9A7B-1C2D3E4F5A6B"
    assert make_error(ErrorCode.INTERNAL_ERROR, "x", request_id=given).error.request_id == given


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


@pytest.mark.parametrize(
    ("code", "retryable"),
    [
        ("DEMO_BUSY", True),
        ("DEMO_BAD_KEY", False),
        ("DEMO_WRONG_PHASE", False),
        ("DEMO_NOT_RUNNING", False),
        ("DEMO_BLOCKED", True),
        ("DEMO_RATE_LIMITED", True),
    ],
)
def test_demo_codes_retryable_flags(code: str, retryable: bool) -> None:
    # Ruling of 7 Dec: busy, blocked and rate limited may work later; the others will not.
    assert RETRYABLE[ErrorCode(code)] is retryable
