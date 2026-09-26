"""Builds the `responses=` dict for a route so every error uses the envelope."""

from typing import Any

from wallet_contract.errors import ErrorCode, ErrorEnvelope


def error_responses(codes_by_status: dict[int, list[ErrorCode]]) -> dict[int | str, dict[str, Any]]:
    """Map each status to the envelope model. A 500 INTERNAL_ERROR is always added."""
    merged = {**codes_by_status, 500: [ErrorCode.INTERNAL_ERROR]}
    return {
        status: {
            "model": ErrorEnvelope,
            "description": "Error envelope. Codes: " + ", ".join(code.value for code in codes),
        }
        for status, codes in merged.items()
    }
