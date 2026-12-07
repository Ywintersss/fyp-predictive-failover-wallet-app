import uuid
from datetime import UTC, datetime
from decimal import Decimal

import pytest
from pydantic import ValidationError

from wallet_contract.models.accounts import Account, AccountCreate
from wallet_contract.models.loadgen import LoadgenStatus, RunMode
from wallet_contract.models.notifications import NotificationPage
from wallet_contract.models.query import HistoryRow, MonthSummary
from wallet_contract.models.status import ServiceStatus
from wallet_contract.models.transactions import TopUp, TopUpCreate, TransferCreate

NOW = datetime(2026, 9, 26, 7, 0, tzinfo=UTC)


def _uuid() -> str:
    return str(uuid.uuid4())


def _transfer(amount: object, **extra: object) -> dict[str, object]:
    return {"id": _uuid(), "from_account_id": _uuid(), "to_account_id": _uuid(), "amount": amount, **extra}


def test_transfer_accepts_string_amount() -> None:
    body = TransferCreate.model_validate_json(
        '{"id": "%s", "from_account_id": "%s", "to_account_id": "%s", "amount": "250.00"}'
        % (_uuid(), _uuid(), _uuid())
    )
    assert body.amount == Decimal("250.00")
    assert body.reference is None


@pytest.mark.parametrize("amount", ["0", "0.00"])
def test_transfer_rejects_zero(amount: str) -> None:
    with pytest.raises(ValidationError):
        TransferCreate.model_validate(_transfer(amount))


def test_transfer_rejects_json_number_amount() -> None:
    raw = '{"id": "%s", "from_account_id": "%s", "to_account_id": "%s", "amount": 250}' % (
        _uuid(),
        _uuid(),
        _uuid(),
    )
    with pytest.raises(ValidationError):
        TransferCreate.model_validate_json(raw)


def test_transfer_reference_max_140() -> None:
    TransferCreate.model_validate(_transfer("1.00", reference="x" * 140))
    with pytest.raises(ValidationError):
        TransferCreate.model_validate(_transfer("1.00", reference="x" * 141))


def test_transfer_id_must_be_uuid4() -> None:
    body = _transfer("1.00")
    body["id"] = str(uuid.uuid1())
    with pytest.raises(ValidationError):
        TransferCreate.model_validate(body)


def test_request_models_forbid_unknown_fields() -> None:
    with pytest.raises(ValidationError):
        TransferCreate.model_validate(_transfer("1.00", balance="5.00"))


def test_topup_cap_is_inclusive_at_10000() -> None:
    TopUpCreate.model_validate({"id": _uuid(), "account_id": _uuid(), "amount": "10000.00"})
    with pytest.raises(ValidationError):
        TopUpCreate.model_validate({"id": _uuid(), "account_id": _uuid(), "amount": "10000.01"})


def test_topup_response_has_updated_at_g1() -> None:
    assert "updated_at" in TopUp.model_fields
    topup = TopUp(
        id=uuid.uuid4(),
        account_id=uuid.uuid4(),
        amount=Decimal("500"),
        balance_after=Decimal("1750"),
        updated_at=NOW,
        created_at=NOW,
    )
    dumped = topup.model_dump(mode="json")
    assert dumped["amount"] == "500.0000"
    assert dumped["balance_after"] == "1750.0000"


def test_account_create_id_optional_g4_and_name_rules() -> None:
    assert AccountCreate.model_validate({"owner_name": "Aina", "currency": "MYR"}).id is None
    assert AccountCreate.model_validate({"owner_name": "  Aina  "}).owner_name == "Aina"
    for bad in ["", "   ", "x" * 81]:
        with pytest.raises(ValidationError):
            AccountCreate.model_validate({"owner_name": bad})
    with pytest.raises(ValidationError):
        AccountCreate.model_validate({"owner_name": "Aina", "currency": "USD"})


def test_account_balance_serialises_as_string() -> None:
    account = Account(
        id=uuid.uuid4(),
        owner_name="Aina",
        currency="MYR",
        balance=Decimal("1250"),
        created_at=NOW,
        updated_at=NOW,
    )
    assert account.model_dump(mode="json")["balance"] == "1250.0000"


def test_history_row_has_counterparty_fields_g2() -> None:
    assert {"direction", "counterparty_id", "counterparty_name"} <= set(HistoryRow.model_fields)
    row = HistoryRow.model_validate(
        {
            "id": _uuid(),
            "direction": "topup",
            "counterparty_id": None,
            "counterparty_name": None,
            "amount": "500.0000",
            "reference": None,
            "created_at": NOW.isoformat(),
        }
    )
    assert row.direction == "topup"


def test_month_summary_month_format_and_time_zone_g5() -> None:
    base = {"account_id": _uuid(), "money_in": "0.0000", "money_out": "0.0000"}
    summary = MonthSummary.model_validate({**base, "month": "2026-10"})
    assert summary.time_zone == "Asia/Kuala_Lumpur"
    with pytest.raises(ValidationError):
        MonthSummary.model_validate({**base, "month": "2026-13"})


def test_notification_page_has_unread_count_g3() -> None:
    page = NotificationPage.model_validate({"items": [], "next_cursor": None, "unread_count": 3})
    assert page.unread_count == 3
    with pytest.raises(ValidationError):
        NotificationPage.model_validate({"items": [], "next_cursor": None, "unread_count": -1})


def test_service_status_shape_g7() -> None:
    status = ServiceStatus.model_validate(
        {
            "service": "transaction",
            "db_reachable": True,
            "db_role": "primary",
            "latency_ms": 4,
            "checked_at": NOW.isoformat(),
        }
    )
    assert status.db_role == "primary"
    with pytest.raises(ValidationError):
        ServiceStatus.model_validate({**status.model_dump(mode="json"), "service": "loadgen"})


def test_loadgen_status_states() -> None:
    idle = LoadgenStatus.model_validate(
        {"state": "idle", "run_id": None, "ends_at": None, "checked_at": NOW.isoformat()}
    )
    assert idle.state == "idle"
    with pytest.raises(ValidationError):
        LoadgenStatus.model_validate({**idle.model_dump(mode="json"), "state": "paused"})


# --- L1 mode (plan 4.1, D368) ----------------------------------------------

_L1_030 = {"state": "running", "run_id": "r-20261208T090000Z-a3f9", "ends_at": None, "checked_at": NOW.isoformat()}


def test_run_mode_values() -> None:
    assert {m.value for m in RunMode} == {"evaluation", "demo"}


def test_loadgen_status_0_3_0_payload_still_validates_with_mode_none() -> None:
    # A Load Generator on contract 0.3.0 sends no mode; the wallet reads that as evaluation.
    assert LoadgenStatus.model_validate(_L1_030).mode is None


@pytest.mark.parametrize("mode", ["demo", "evaluation", None])
def test_loadgen_status_accepts_each_mode(mode: str | None) -> None:
    assert LoadgenStatus.model_validate({**_L1_030, "mode": mode}).mode == mode


def test_loadgen_status_rejects_unknown_mode() -> None:
    with pytest.raises(ValidationError):
        LoadgenStatus.model_validate({**_L1_030, "mode": "rehearsal"})


def test_loadgen_status_still_ignores_extra_fields() -> None:
    # No model_config change (plan 4.1): extra stays "ignore".
    status = LoadgenStatus.model_validate({**_L1_030, "mode": "demo", "later_field": 1})
    assert "later_field" not in status.model_dump()


def test_loadgen_status_mode_is_optional_in_openapi(openapi_spec: dict[str, object]) -> None:
    schema = openapi_spec["components"]["schemas"]["LoadgenStatus"]  # type: ignore[index]
    assert "mode" in schema["properties"]
    assert "mode" not in schema.get("required", [])


def test_month_summary_rejects_non_ascii_digits() -> None:
    base = {"account_id": _uuid(), "money_in": "0.0000", "money_out": "0.0000"}
    with pytest.raises(ValidationError):
        MonthSummary.model_validate({**base, "month": "\uff12\uff10\uff12\uff16-09"})


def _transaction(**overrides: object) -> dict[str, object]:
    return {
        "id": _uuid(),
        "kind": "transfer",
        "from_account_id": _uuid(),
        "from_name": "Aina",
        "to_account_id": _uuid(),
        "to_name": "Ben",
        "amount": "250.0000",
        "reference": None,
        "created_at": NOW.isoformat(),
        **overrides,
    }


def test_transaction_carries_party_names_cc_024() -> None:
    from wallet_contract.models.transactions import Transaction

    transfer = Transaction.model_validate(_transaction())
    assert (transfer.from_name, transfer.to_name) == ("Aina", "Ben")
    topup = Transaction.model_validate(_transaction(kind="topup", from_account_id=None, from_name=None))
    assert topup.from_name is None
    with pytest.raises(ValidationError):
        Transaction.model_validate(_transaction(to_name=None))
    schema = Transaction.model_json_schema()
    assert {"from_name", "to_name"} <= set(schema["required"])


def test_direction_filter_is_in_or_out_cc_025() -> None:
    from wallet_contract.models.query import DirectionFilter

    assert {d.value for d in DirectionFilter} == {"in", "out"}


def test_month_summary_money_in_includes_topups_cc_025() -> None:
    props = MonthSummary.model_json_schema()["properties"]
    assert "top-ups" in props["money_in"]["description"]
