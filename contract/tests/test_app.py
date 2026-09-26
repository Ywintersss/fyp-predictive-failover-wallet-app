import uuid
from collections.abc import Iterator
from typing import Any

import pytest
from fastapi.testclient import TestClient

from wallet_contract.app import app
from wallet_contract.models.internal import N1_PATH

ENVELOPE_REF = "#/components/schemas/ErrorEnvelope"
MONEY_FIELDS = {"amount", "balance", "balance_after", "from_balance_after", "money_in", "money_out"}

EXPECTED_OPERATIONS = {
    ("post", "/api/accounts"),
    ("get", "/api/accounts/{account_id}"),
    ("post", "/api/transfers"),
    ("post", "/api/topups"),
    ("get", "/api/transactions/{transaction_id}"),
    ("get", "/api/query/accounts"),
    ("get", "/api/query/accounts/{account_id}"),
    ("get", "/api/query/accounts/{account_id}/transactions"),
    ("get", "/api/query/transactions/{transaction_id}"),
    ("get", "/api/query/accounts/{account_id}/summary"),
    ("get", "/api/query/accounts/{account_id}/export.csv"),
    ("get", "/api/query/accounts/{account_id}/recipients"),
    ("get", "/api/notifications"),
    ("post", "/api/notifications/read"),
    ("get", "/api/loadgen/status"),
    ("get", "/api/status/{service}"),
}

client = TestClient(app)


def _operations(spec: dict[str, Any]) -> set[tuple[str, str]]:
    return {(method, path) for path, ops in spec["paths"].items() for method in ops}


def _walk(node: object) -> Iterator[dict[str, Any]]:
    if isinstance(node, dict):
        yield node
        for value in node.values():
            yield from _walk(value)
    elif isinstance(node, list):
        for value in node:
            yield from _walk(value)


def test_every_public_endpoint_and_nothing_else(openapi_spec: dict[str, Any]) -> None:
    assert _operations(openapi_spec) == EXPECTED_OPERATIONS


def test_internal_health_and_metrics_are_excluded(openapi_spec: dict[str, Any]) -> None:
    paths = set(openapi_spec["paths"])
    assert N1_PATH not in paths
    assert not any(p.startswith("/internal") or p in {"/healthz", "/metrics"} for p in paths)


def test_no_number_type_anywhere(openapi_spec: dict[str, Any]) -> None:
    offenders = [
        node
        for node in _walk(openapi_spec)
        if node.get("type") == "number" or (isinstance(node.get("type"), list) and "number" in node["type"])
    ]
    assert offenders == []


def test_money_fields_are_patterned_strings(openapi_spec: dict[str, Any]) -> None:
    seen = 0
    for schema in openapi_spec["components"]["schemas"].values():
        for name, prop in schema.get("properties", {}).items():
            if name in MONEY_FIELDS:
                seen += 1
                assert prop["type"] == "string", name
                assert "pattern" in prop, name
    assert seen >= 10


@pytest.mark.parametrize(
    "path", ["/api/accounts", "/api/transfers", "/api/topups", "/api/notifications/read"]
)
def test_write_routes_document_422_and_503_with_envelope(openapi_spec: dict[str, Any], path: str) -> None:
    responses = openapi_spec["paths"][path]["post"]["responses"]
    for status in ("422", "503"):
        schema = responses[status]["content"]["application/json"]["schema"]
        assert schema == {"$ref": ENVELOPE_REF}, (path, status)


def test_fastapi_default_validation_schema_is_gone(openapi_spec: dict[str, Any]) -> None:
    schemas = openapi_spec["components"]["schemas"]
    assert "HTTPValidationError" not in schemas
    assert "ValidationError" not in schemas


@pytest.mark.parametrize("path", ["/api/transfers", "/api/topups"])
def test_idempotent_writes_document_200_201_409(openapi_spec: dict[str, Any], path: str) -> None:
    op = openapi_spec["paths"][path]["post"]
    assert {"200", "201", "409"} <= set(op["responses"])
    assert "IDEMPOTENCY_CONFLICT" in op["description"]


def test_export_is_csv(openapi_spec: dict[str, Any]) -> None:
    op = openapi_spec["paths"]["/api/query/accounts/{account_id}/export.csv"]["get"]
    assert "text/csv" in op["responses"]["200"]["content"]
    assert "10,000" in op["description"]


def test_stub_returns_501_envelope() -> None:
    body = {
        "id": str(uuid.uuid4()),
        "from_account_id": str(uuid.uuid4()),
        "to_account_id": str(uuid.uuid4()),
        "amount": "250.00",
    }
    response = client.post("/api/transfers", json=body)
    assert response.status_code == 501
    assert response.json()["error"]["code"] == "INTERNAL_ERROR"
    assert client.get("/api/loadgen/status").status_code == 501


def test_validation_errors_use_the_envelope() -> None:
    body = {
        "id": str(uuid.uuid4()),
        "from_account_id": str(uuid.uuid4()),
        "to_account_id": str(uuid.uuid4()),
        "amount": 250,
    }
    response = client.post("/api/transfers", json=body)
    assert response.status_code == 422
    error = response.json()["error"]
    assert error["code"] == "VALIDATION_ERROR"
    assert error["retryable"] is False
    assert "amount" in error["message"]


def test_q5_month_query_rejects_non_ascii_digits() -> None:
    response = client.get(
        f"/api/query/accounts/{uuid.uuid4()}/summary", params={"month": "\uff12\uff10\uff12\uff16-09"}
    )
    assert response.status_code == 422


def test_every_error_response_is_json_envelope(openapi_spec: dict[str, Any]) -> None:
    # Guards Q6 in particular: its CSV response class must not leak into error media types.
    wrong = [
        (method, path, status, sorted(response.get("content", {})))
        for path, ops in openapi_spec["paths"].items()
        for method, op in ops.items()
        for status, response in op["responses"].items()
        if not status.startswith("2")
        and response.get("content") != {"application/json": {"schema": {"$ref": ENVELOPE_REF}}}
    ]
    assert wrong == []


def test_q3_direction_filter_documents_in_and_out(openapi_spec: dict[str, Any]) -> None:
    op = openapi_spec["paths"]["/api/query/accounts/{account_id}/transactions"]["get"]
    assert openapi_spec["components"]["schemas"]["DirectionFilter"]["enum"] == ["in", "out"]
    assert "'in' includes top-ups" in op["description"]


def test_only_transfers_document_upstream_unavailable_cc_026(openapi_spec: dict[str, Any]) -> None:
    def codes_503(path: str) -> str:
        return openapi_spec["paths"][path]["post"]["responses"]["503"]["description"]

    assert "UPSTREAM_UNAVAILABLE" in codes_503("/api/transfers")
    assert "UPSTREAM_UNAVAILABLE" not in codes_503("/api/topups")
    assert "DB_UNAVAILABLE" in codes_503("/api/topups")


@pytest.mark.parametrize("path", ["/api/accounts", "/api/transfers", "/api/topups"])
def test_idempotent_routes_define_same_payload(openapi_spec: dict[str, Any], path: str) -> None:
    assert '"250.5" equals "250.50"' in openapi_spec["paths"][path]["post"]["description"]


def test_no_nonstandard_uuid4_format(openapi_spec: dict[str, Any]) -> None:
    assert not [node for node in _walk(openapi_spec) if node.get("format") == "uuid4"]
