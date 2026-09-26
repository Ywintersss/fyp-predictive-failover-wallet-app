"""Builds the `responses=` dict for a route so every error uses the envelope."""

from typing import Any

from wallet_contract.errors import ErrorCode, ErrorEnvelope

_ENVELOPE_JSON = {"application/json": {"schema": {"$ref": "#/components/schemas/ErrorEnvelope"}}}


def error_responses(
    codes_by_status: dict[int, list[ErrorCode]], *, json_route: bool = True
) -> dict[int | str, dict[str, Any]]:
    """Map each status to the envelope model. A 500 INTERNAL_ERROR is always added.

    FastAPI documents `model=` responses under the route's own media type. For a
    non-JSON route (Q6 CSV) pass json_route=False: the envelope is then declared
    explicitly as application/json. The ErrorEnvelope component itself is
    registered by the JSON routes, which use `model=`.
    """
    merged = {**codes_by_status, 500: [ErrorCode.INTERNAL_ERROR]}
    body: dict[str, Any] = {"model": ErrorEnvelope} if json_route else {"content": _ENVELOPE_JSON}
    return {
        status: {
            **body,
            "description": "Error envelope. Codes: " + ", ".join(code.value for code in codes),
        }
        for status, codes in merged.items()
    }
