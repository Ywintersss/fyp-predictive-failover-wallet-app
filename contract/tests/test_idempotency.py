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
