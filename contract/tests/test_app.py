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
    ("get", "/api/demo/status"),
    ("get", "/api/demo/live"),
    ("get", "/api/demo/auth"),
    ("post", "/api/demo/runs"),
    ("post", "/api/demo/runs/current/fault"),
    ("post", "/api/demo/runs/current/abort"),
    ("post", "/api/demo/runs/current/decision"),
    ("get", "/ghosts/{ghost_id}.json"),
}

KEYED_DEMO_ROUTES = {
    ("get", "/api/demo/auth"),
    ("post", "/api/demo/runs"),
    ("post", "/api/demo/runs/current/fault"),
    ("post", "/api/demo/runs/current/abort"),
    ("post", "/api/demo/runs/current/decision"),
}

# Non-money floats in the demo models (CC-131). Money is guarded by the patterned-string test below.
NUMBER_FIELDS_ALLOWED = {
    ("LiveSample", "t_s"),
    ("LiveSample", "latency_ms"),
    ("Milestone", "t_inj_s"),
    ("DemoReport", "theta"),
    ("DemoReport", "window_s"),
    ("DemoReport", "mttr_estimate_s"),
    ("DemoStatus", "theta"),
    ("Figure", "value"),
    ("GhostMilestone", "t_inj_s"),
    ("GhostRun", "theta"),
    ("Recommendation", "score"),
    ("Recommendation", "theta"),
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


def _is_number(node: dict[str, Any]) -> bool:
    return node.get("type") == "number" or (isinstance(node.get("type"), list) and "number" in node["type"])


def test_no_number_type_outside_the_allowed_fields(openapi_spec: dict[str, Any]) -> None:
    # Was test_no_number_type_anywhere. Numbers are allowed only on the listed demo fields,
    # so a money field typed as a number still fails here (CC-131).
    numeric_props = {
        (schema_name, prop_name)
        for schema_name, schema in openapi_spec["components"]["schemas"].items()
        for prop_name, prop in schema.get("properties", {}).items()
        if any(_is_number(node) for node in _walk(prop))
    }
    assert numeric_props == NUMBER_FIELDS_ALLOWED
    assert not [node for node in _walk(openapi_spec["paths"]) if _is_number(node)]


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


# --- demo console stub routes (plan v1.1 Section 4.5) -------------------------

SCHEMA_REF = "#/components/schemas/"


def _error_codes(op: dict[str, Any], status: str) -> str:
    return op["responses"][status]["description"]


def test_api_version_is_0_3_0(openapi_spec: dict[str, Any]) -> None:
    assert openapi_spec["info"]["version"] == "0.3.0"


def test_keyed_demo_routes_require_the_key_header(openapi_spec: dict[str, Any]) -> None:
    for method, path in EXPECTED_OPERATIONS:
        op = openapi_spec["paths"][path][method]
        headers = [p for p in op.get("parameters", []) if p["in"] == "header" and p["name"] == "X-Demo-Key"]
        if (method, path) in KEYED_DEMO_ROUTES:
            assert len(headers) == 1 and headers[0]["required"] is True, path
        else:
            assert headers == [], path


@pytest.mark.parametrize(
    ("method", "path", "status", "codes"),
    [
        ("get", "/api/demo/live", "404", ["DEMO_NOT_RUNNING"]),
        ("get", "/api/demo/auth", "401", ["DEMO_BAD_KEY"]),
        ("get", "/api/demo/auth", "429", ["DEMO_RATE_LIMITED"]),
        ("post", "/api/demo/runs", "401", ["DEMO_BAD_KEY"]),
        ("post", "/api/demo/runs", "409", ["DEMO_BUSY"]),
        ("post", "/api/demo/runs", "429", ["DEMO_RATE_LIMITED"]),
        ("post", "/api/demo/runs", "503", ["DEMO_BLOCKED"]),
        ("post", "/api/demo/runs/current/fault", "409", ["DEMO_WRONG_PHASE"]),
        ("post", "/api/demo/runs/current/abort", "409", ["DEMO_NOT_RUNNING"]),
        ("post", "/api/demo/runs/current/decision", "401", ["DEMO_BAD_KEY"]),
        ("post", "/api/demo/runs/current/decision", "409", ["DEMO_WRONG_PHASE"]),
        ("post", "/api/demo/runs/current/decision", "422", ["VALIDATION_ERROR"]),
        ("post", "/api/demo/runs/current/decision", "429", ["DEMO_RATE_LIMITED"]),
    ],
)
def test_demo_routes_document_their_codes(
    openapi_spec: dict[str, Any], method: str, path: str, status: str, codes: list[str]
) -> None:
    description = _error_codes(openapi_spec["paths"][path][method], status)
    assert all(code in description for code in codes), (path, status, description)


def test_demo_status_documents_only_500(openapi_spec: dict[str, Any]) -> None:
    op = openapi_spec["paths"]["/api/demo/status"]["get"]
    assert {s for s in op["responses"] if not s.startswith("2")} == {"500"}


@pytest.mark.parametrize(
    ("method", "path", "status", "model"),
    [
        ("get", "/api/demo/status", "200", "DemoStatus"),
        ("get", "/api/demo/live", "200", "LiveFeed"),
        ("post", "/api/demo/runs", "202", "DemoStatus"),
        ("post", "/api/demo/runs/current/fault", "202", "DemoStatus"),
        ("post", "/api/demo/runs/current/abort", "202", "DemoStatus"),
        ("post", "/api/demo/runs/current/decision", "202", "DemoStatus"),
        ("get", "/ghosts/{ghost_id}.json", "200", "GhostRun"),
    ],
)
def test_demo_success_bodies(openapi_spec: dict[str, Any], method: str, path: str, status: str, model: str) -> None:
    content = openapi_spec["paths"][path][method]["responses"][status]["content"]
    assert content["application/json"]["schema"] == {"$ref": SCHEMA_REF + model}


def test_demo_auth_is_204_without_body(openapi_spec: dict[str, Any]) -> None:
    ok = openapi_spec["paths"]["/api/demo/auth"]["get"]["responses"]["204"]
    assert "content" not in ok


def test_demo_start_body_is_the_start_request(openapi_spec: dict[str, Any]) -> None:
    body = openapi_spec["paths"]["/api/demo/runs"]["post"]["requestBody"]
    assert body["required"] is True
    assert body["content"]["application/json"]["schema"] == {"$ref": SCHEMA_REF + "DemoStartRequest"}
    assert openapi_spec["components"]["schemas"]["DemoStartRequest"]["additionalProperties"] is False


def test_demo_decision_body_is_the_decision_request(openapi_spec: dict[str, Any]) -> None:
    op = openapi_spec["paths"]["/api/demo/runs/current/decision"]["post"]
    assert op["requestBody"]["required"] is True
    assert op["requestBody"]["content"]["application/json"]["schema"] == {"$ref": SCHEMA_REF + "DemoDecisionRequest"}
    assert openapi_spec["components"]["schemas"]["DemoDecisionRequest"]["additionalProperties"] is False
    # Same documented answers as the other keyed POSTs, plus 409; no new error code.
    assert set(op["responses"]) == {"202", "401", "409", "422", "429", "500"}


def test_demo_live_after_s_is_an_optional_integer(openapi_spec: dict[str, Any]) -> None:
    params = openapi_spec["paths"]["/api/demo/live"]["get"]["parameters"]
    (after_s,) = [p for p in params if p["name"] == "after_s"]
    assert after_s["in"] == "query"
    assert after_s.get("required", False) is False
    assert {"type": "integer"} in after_s["schema"]["anyOf"]


@pytest.mark.parametrize(
    ("method", "path"),
    [
        ("get", "/api/demo/status"),
        ("get", "/api/demo/live"),
        ("get", "/api/demo/auth"),
        ("post", "/api/demo/runs/current/fault"),
        ("post", "/api/demo/runs/current/abort"),
        ("get", "/ghosts/slow-then-crash-reactive.json"),
    ],
)
def test_demo_stubs_return_501(method: str, path: str) -> None:
    response = client.request(method.upper(), path, headers={"X-Demo-Key": "k"})
    assert response.status_code == 501
    assert response.json()["error"]["code"] == "INTERNAL_ERROR"


def test_demo_start_stub_returns_501_for_a_valid_body() -> None:
    response = client.post("/api/demo/runs", json={"arm": "proactive", "scenario": "slow-then-crash"},
                           headers={"X-Demo-Key": "k"})
    assert response.status_code == 501


@pytest.mark.parametrize("decision", ["approve", "decline"])
def test_demo_decision_stub_returns_501_for_a_valid_body(decision: str) -> None:
    response = client.post("/api/demo/runs/current/decision", json={"decision": decision},
                           headers={"X-Demo-Key": "k"})
    assert response.status_code == 501
    assert response.json()["error"]["code"] == "INTERNAL_ERROR"


@pytest.mark.parametrize("body", [{"decision": "approve", "x": 1}, {"decision": "maybe"}, {}])
def test_demo_decision_refuses_bad_bodies_with_the_envelope(body: dict[str, Any]) -> None:
    response = client.post("/api/demo/runs/current/decision", json=body, headers={"X-Demo-Key": "k"})
    assert response.status_code == 422
    assert response.json()["error"]["code"] == "VALIDATION_ERROR"


def test_demo_decision_without_the_key_is_a_422() -> None:
    response = client.post("/api/demo/runs/current/decision", json={"decision": "approve"})
    assert response.status_code == 422
    assert response.json()["error"]["code"] == "VALIDATION_ERROR"


def test_demo_start_refuses_extra_fields_with_the_envelope() -> None:
    response = client.post("/api/demo/runs", json={"arm": "proactive", "scenario": "slow-then-crash", "x": 1},
                           headers={"X-Demo-Key": "k"})
    assert response.status_code == 422
    assert response.json()["error"]["code"] == "VALIDATION_ERROR"


def test_keyed_route_without_key_is_a_validation_error() -> None:
    response = client.get("/api/demo/auth")
    assert response.status_code == 422
    assert response.json()["error"]["code"] == "VALIDATION_ERROR"
