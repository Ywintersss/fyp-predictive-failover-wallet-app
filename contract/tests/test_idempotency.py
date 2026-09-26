import pytest
from pydantic import BaseModel

from wallet_contract.models.accounts import AccountCreate
from wallet_contract.models.transactions import TopUpCreate, TransferCreate


@pytest.mark.parametrize("model", [TransferCreate, TopUpCreate, AccountCreate])
def test_id_field_documents_the_idempotency_rule(model: type[BaseModel]) -> None:
    description = model.model_json_schema()["properties"]["id"]["description"]
    assert "same payload returns 200" in description
    assert "409 IDEMPOTENCY_CONFLICT" in description


def test_account_id_explains_omission_risk() -> None:
    description = AccountCreate.model_json_schema()["properties"]["id"]["description"]
    assert "duplicate account" in description


SAME_PAYLOAD = 'compared on validated values, with amounts compared as Decimal, so "250.5" equals "250.50"'


@pytest.mark.parametrize("model", [TransferCreate, TopUpCreate, AccountCreate])
def test_rule_defines_same_payload_cc_028(model: type[BaseModel]) -> None:
    assert SAME_PAYLOAD in model.model_json_schema()["properties"]["id"]["description"]


def test_readme_states_same_payload_rule() -> None:
    from pathlib import Path

    readme = (Path(__file__).resolve().parent.parent / "README.md").read_text(encoding="utf-8")
    assert SAME_PAYLOAD in readme


@pytest.mark.parametrize("model", [TransferCreate, TopUpCreate, AccountCreate])
def test_id_uses_standard_uuid_format_cc_029(model: type[BaseModel]) -> None:
    import json

    id_schema = model.model_json_schema()["properties"]["id"]
    assert "uuid4" not in json.dumps(id_schema)
    assert '"format": "uuid"' in json.dumps(id_schema)
    assert "UUIDv4" in id_schema["description"]
