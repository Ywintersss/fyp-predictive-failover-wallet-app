import uuid
from decimal import Decimal

import pytest
from wallet_contract.models.transactions import TransferCreate

from wallet_services.transaction.logic import lock_order, same_transfer

A = uuid.UUID("00000000-0000-4000-8000-000000000001")
B = uuid.UUID("00000000-0000-4000-8000-000000000002")


def test_lock_order_is_lower_uuid_first_for_both_argument_orders() -> None:
    assert lock_order(A, B) == (A, B)
    assert lock_order(B, A) == (A, B)


def test_lock_order_ids_differing_only_in_last_byte() -> None:
    low = uuid.UUID("7dbe97d1-57c8-55e2-9c54-88cea0023000")
    high = uuid.UUID("7dbe97d1-57c8-55e2-9c54-88cea00230ff")
    assert lock_order(high, low) == (low, high)
    assert lock_order(low, high) == (low, high)


def test_lock_order_matches_postgres_uuid_byte_order() -> None:
    # PostgreSQL compares uuid bytes left to right, the same as UUID.int ordering.
    first = uuid.UUID("80000000-0000-4000-8000-000000000000")
    second = uuid.UUID("7fffffff-ffff-4fff-bfff-ffffffffffff")
    assert lock_order(first, second) == (second, first)
    assert second.bytes < first.bytes


def _body(**overrides: object) -> TransferCreate:
    data = {"id": str(uuid.uuid4()), "from_account_id": str(A), "to_account_id": str(B), "amount": "250.5", **overrides}
    return TransferCreate.model_validate(data)


def _stored(body: TransferCreate, **overrides: object) -> dict[str, object]:
    row = {
        "kind": "transfer",
        "from_account_id": body.from_account_id,
        "to_account_id": body.to_account_id,
        "amount": Decimal("250.5000"),  # what NUMERIC(19,4) returns
        "reference": body.reference,
    }
    row.update(overrides)
    return row


def test_same_payload_compares_amounts_as_decimal() -> None:
    first = _body(amount="250.5")
    second = _body(id=str(first.id), amount="250.50")
    assert same_transfer(_stored(first), second)


def test_omitted_reference_equals_null() -> None:
    omitted = _body()
    explicit = _body(id=str(omitted.id), reference=None)
    assert same_transfer(_stored(omitted, reference=None), explicit)
    assert same_transfer(_stored(explicit, reference=None), omitted)


@pytest.mark.parametrize(
    "overrides",
    [
        {"amount": Decimal("250.5100")},
        {"to_account_id": uuid.UUID("00000000-0000-4000-8000-000000000003")},
        {"from_account_id": uuid.UUID("00000000-0000-4000-8000-000000000003")},
        {"reference": "Dinner"},
        {"kind": "topup"},
    ],
)
def test_different_payload_is_not_the_same(overrides: dict[str, object]) -> None:
    body = _body()
    assert not same_transfer(_stored(body, **overrides), body)


def test_empty_reference_differs_from_null() -> None:
    body = _body(reference="")
    assert not same_transfer(_stored(body, reference=None), body)
