from decimal import Decimal

import pytest
from pydantic import TypeAdapter, ValidationError

from wallet_contract.money import MoneyIn, MoneyOut, PositiveMoneyIn

money_in = TypeAdapter(MoneyIn)
money_out = TypeAdapter(MoneyOut)
positive_in = TypeAdapter(PositiveMoneyIn)


@pytest.mark.parametrize(
    ("raw", "expected"),
    [
        ('"250"', Decimal("250")),
        ('"250.5"', Decimal("250.5")),
        ('"250.50"', Decimal("250.50")),
        ('"0"', Decimal("0")),
        ('"999999999999999.99"', Decimal("999999999999999.99")),
    ],
)
def test_money_in_accepts_decimal_strings(raw: str, expected: Decimal) -> None:
    assert money_in.validate_json(raw) == expected


@pytest.mark.parametrize(
    "raw",
    [
        "250",  # JSON number
        "250.5",  # JSON float
        "true",  # JSON bool
        '"250.555"',
        '"-1"',
        '"1e3"',
        '""',
        '" 250"',
        '"250\\n"',
        '"007"',
        '"250."',
        '"NaN"',
        '"1000000000000000"',  # 16 integer digits
    ],
)
def test_money_in_rejects_everything_else(raw: str) -> None:
    with pytest.raises(ValidationError):
        money_in.validate_json(raw)


def test_positive_money_in_rejects_zero() -> None:
    with pytest.raises(ValidationError):
        positive_in.validate_json('"0.00"')
    assert positive_in.validate_json('"0.01"') == Decimal("0.01")


@pytest.mark.parametrize(
    ("value", "expected"),
    [
        (Decimal("250"), b'"250.0000"'),
        (Decimal("0.1"), b'"0.1000"'),
        (Decimal("1E+3"), b'"1000.0000"'),
        (Decimal("1250.1234"), b'"1250.1234"'),
    ],
)
def test_money_out_serialises_with_four_places(value: Decimal, expected: bytes) -> None:
    assert money_out.dump_json(money_out.validate_python(value)) == expected


def test_money_out_accepts_decimal_strings_up_to_four_places() -> None:
    assert money_out.validate_json('"250.0000"') == Decimal("250.0000")
    assert money_out.validate_json('"250.5"') == Decimal("250.5")


@pytest.mark.parametrize(
    "value",
    [250, 250.0, True, Decimal("1.00005"), Decimal("NaN"), Decimal("-0"), Decimal("-1")],
)
def test_money_out_rejects_numbers_and_odd_decimals(value: object) -> None:
    with pytest.raises(ValidationError):
        money_out.validate_python(value)


def test_both_types_are_strings_in_both_schema_modes() -> None:
    for adapter in (money_in, money_out, positive_in):
        for mode in ("validation", "serialization"):
            schema = adapter.json_schema(mode=mode)
            assert schema["type"] == "string"
            assert "pattern" in schema


@pytest.mark.parametrize("raw", ['"1\u0664"', '"\uff11"', '"1.\u0665\u0665"'])
def test_money_in_rejects_non_ascii_digits(raw: str) -> None:
    # Python's \d matches Unicode digits; the published pattern is read as ASCII-only.
    with pytest.raises(ValidationError):
        money_in.validate_json(raw)


def test_money_out_rejects_non_ascii_digits() -> None:
    with pytest.raises(ValidationError):
        money_out.validate_json('"1\u0664.0000"')
