import json
import uuid
from decimal import Decimal

import pytest
from pydantic import ValidationError

from wallet_contract.models.internal import N1_PATH, NotificationCreate


def _body(amount: object) -> dict[str, object]:
    return {
        "transaction_id": str(uuid.uuid4()),
        "account_id": str(uuid.uuid4()),
        "message": "You received RM 250.00 from Aina",
        "amount": amount,
    }


def test_n1_accepts_four_place_string() -> None:
    assert NotificationCreate.model_validate(_body("250.0000")).amount == Decimal("250.0000")


def test_n1_rejects_json_number() -> None:
    with pytest.raises(ValidationError):
        NotificationCreate.model_validate_json(json.dumps(_body(250)))


def test_n1_path_is_internal() -> None:
    assert N1_PATH.startswith("/internal/")
