"""Money types for the wallet contract.

Money is a decimal string on the wire in both directions. It is never a float,
because a float cannot hold 0.10 exactly and the research measures money
movements that must reconcile to the sen.
"""

import re
from decimal import Decimal
from typing import Annotated, Any

from pydantic import AfterValidator, PlainSerializer, PlainValidator, WithJsonSchema

# [0-9], not \d: Python's \d matches any Unicode digit (CC-021).
MONEY_IN_PATTERN = r"^(0|[1-9][0-9]{0,14})(\.[0-9]{1,2})?$"
MONEY_OUT_PATTERN = r"^(0|[1-9][0-9]{0,14})\.[0-9]{4}$"

_MONEY_IN_RE = re.compile(MONEY_IN_PATTERN)
# Accepted when a MoneyOut value arrives as a string (internal N1 calls).
_MONEY_OUT_INPUT_RE = re.compile(r"^(0|[1-9][0-9]{0,14})(\.[0-9]{1,4})?$")
_FOUR_PLACES = Decimal("0.0001")
_LIMIT = Decimal(10) ** 15  # NUMERIC(19,4) holds 15 integer digits


def _parse_money_in(value: Any) -> Decimal:
    # Critical: reject JSON numbers before anything else. A float may already
    # have lost precision by the time it reaches us.
    if not isinstance(value, str):
        raise ValueError('money must be a decimal string, for example "250.00"')
    if not _MONEY_IN_RE.fullmatch(value):
        raise ValueError("money must be a non-negative amount with at most 2 decimal places")
    return Decimal(value)


def _parse_money_out(value: Any) -> Decimal:
    if isinstance(value, str):
        if not _MONEY_OUT_INPUT_RE.fullmatch(value):
            raise ValueError("money must be a non-negative amount with at most 4 decimal places")
        return Decimal(value)
    if not isinstance(value, Decimal):
        raise ValueError("money must be a Decimal or a decimal string, never a float or int")
    if not value.is_finite() or value.is_signed() or value >= _LIMIT:
        raise ValueError("money must be a finite, non-negative amount below 10^15")
    # Refuse to round silently: the database column holds 4 places.
    exponent = value.as_tuple().exponent
    if isinstance(exponent, int) and exponent < -4:
        raise ValueError("money must have at most 4 decimal places")
    return value


def _serialise_money_out(value: Decimal) -> str:
    # format "f" never produces an exponent, so 1E+3 prints as 1000.0000.
    return format(value.quantize(_FOUR_PLACES), "f")


def _require_positive(value: Decimal) -> Decimal:
    if value <= 0:
        raise ValueError("amount must be above zero")
    return value


MoneyIn = Annotated[
    Decimal,
    PlainValidator(_parse_money_in),
    WithJsonSchema({"type": "string", "pattern": MONEY_IN_PATTERN, "examples": ["250.00"]}),
]
"""Request money: a decimal string with at most 2 places. JSON numbers are rejected."""

MoneyOut = Annotated[
    Decimal,
    PlainValidator(_parse_money_out),
    PlainSerializer(_serialise_money_out, return_type=str),
    WithJsonSchema({"type": "string", "pattern": MONEY_OUT_PATTERN, "examples": ["250.0000"]}),
]
"""Response money: serialised as a string with exactly 4 places, matching NUMERIC(19,4)."""

PositiveMoneyIn = Annotated[MoneyIn, AfterValidator(_require_positive)]
"""Request money that must be above zero (T1 and T2 amounts)."""
