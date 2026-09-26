# Phase A Contract Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the `wallet_contract` Python package: Pydantic models for every wallet endpoint, a stub FastAPI app that returns 501 everywhere, and a deterministic `contract/openapi.json` in which every money field is `type: string`.

**Architecture:** A `uv` project in `contract/` with one model module per service. Money is two `Annotated[Decimal, ...]` types. Their validators accept only strings, and `WithJsonSchema` pins them to `type: string` in both schema modes. The stub app declares every success and error response through one helper, so the error envelope is a single `$ref`. An export script writes sorted, LF-only JSON.

**Tech Stack:** Python 3.13, uv 0.12.19, FastAPI 0.141.1, Pydantic 2.13.5, pytest, httpx (TestClient), openapi-spec-validator, hatchling (build backend).

**Spec:** `docs/CC_KICKOFF.md` Section 6 (the brief) and `docs/superpowers/specs/2026-09-26-wallet-kickoff-design.md` (approved design). Endpoint list and gaps G1 to G9: `frontend/SCREENS.md` Sections 1.1, 2.2 and 5.

## Global Constraints

- Python 3.13 (`requires-python = "==3.13.*"`). Commands use `python`, never `python3`. All Python commands run from `contract/` through `uv run`.
- Exact pins: `fastapi==0.141.1`, `pydantic==2.13.5`. Every other dependency pinned with `==` and logged in the notes before it is added.
- Money is never a `float`. No `float(`, no `type: number` anywhere in the spec.
- `MoneyIn` regex, verbatim: `^(0|[1-9]\d{0,14})(\.\d{1,2})?$`. `MoneyOut` serialises with exactly 4 decimal places.
- Error envelope, verbatim shape: `{ "error": { "code", "message", "retryable", "request_id" } }`.
- `/internal/*`, `/healthz` and `/metrics` never appear in the public spec.
- Spec files (`frontend/DESIGN.md`, `frontend/SCREENS.md`, `docs/CC_KICKOFF.md`) are read-only.
- `docs/dev-notes/IMPLEMENTATION_NOTES.md` is append-only. Use the next free `CC-` number and never renumber.
- Doc prose has no em dashes.
- One commit per brief step, message `phase-a/<step>: <summary>`, ending with the line `Co-Authored-By: Claude <claude@anthropic.com>`. Work is committed directly on `main`.

## Review Focus

1. **Money strings that look valid but aren't** (`" 250"`, `"250\n"`, `"007"`, `"250."`, `"NaN"`, JSON `true`). All must be rejected by `MoneyIn`. Pinned in Task 2.
2. **Decimals that `MoneyOut` would round or print oddly** (`Decimal("1.00005")`, `Decimal("NaN")`, `Decimal("-0")`, `Decimal("1E+3")`). Reject the first three, print `"1000.0000"` for the last. Pinned in Task 2.
3. **Boundary amounts:** `"0"` passes `MoneyIn` but fails T1 and T2. `"10000.00"` passes the top-up cap and `"10000.01"` fails. A 15-digit integer passes and 16 digits fail. Pinned in Tasks 2 and 4.
4. **Whitespace-only owner name** (`"   "`) must be rejected by A1. Pinned in Task 4.
5. **CRLF or hash-seed ordering leaking into `openapi.json`**, which would break "no git diff" on Windows. Pinned in Task 8 with two subprocess runs under different `PYTHONHASHSEED` values and a no-`\r` check.

---

## File structure

```
.gitattributes                         LF everywhere (Task 1)
contract/
├── pyproject.toml                     Task 1
├── uv.lock                            Task 1 (generated)
├── .python-version                    Task 1
├── README.md                          Task 9
├── openapi.json                       Task 8 (generated)
├── wallet_contract/
│   ├── __init__.py                    Task 1
│   ├── money.py                       Task 2
│   ├── errors.py                      Task 3
│   ├── responses.py                   Task 3
│   ├── pagination.py                  Task 4
│   ├── idempotency.py                 Task 6
│   ├── app.py                         Task 7
│   └── models/
│       ├── __init__.py                Task 4
│       ├── accounts.py                Task 4
│       ├── transactions.py            Task 4
│       ├── query.py                   Task 4
│       ├── notifications.py           Task 4
│       ├── loadgen.py                 Task 4
│       ├── status.py                  Task 4
│       └── internal.py                Task 5
├── scripts/export_openapi.py          Task 8
└── tests/
    ├── conftest.py                    Task 7
    ├── test_money.py                  Task 2
    ├── test_errors.py                 Task 3
    ├── test_models.py                 Task 4
    ├── test_internal.py               Task 5
    ├── test_idempotency.py            Task 6
    ├── test_app.py                    Task 7
    ├── test_export.py                 Task 8
    └── test_openapi_valid.py          Task 10
```

Tests land in the same commit as the brief step they cover, because TDD needs the test before the code. The brief's step 10 commit adds the OpenAPI 3.1 validation test and closes the phase. This is logged in Task 10.

---

### Task 1: uv project skeleton (brief step 1)

**Files:**
- Create: `.gitattributes`, `contract/pyproject.toml`, `contract/.python-version`, `contract/wallet_contract/__init__.py`, `contract/tests/__init__.py` (empty)
- Modify: `docs/dev-notes/IMPLEMENTATION_NOTES.md` (append)

**Interfaces:**
- Produces: an installable package `wallet_contract` importable under `uv run`, and `uv run pytest` working from `contract/`.

- [ ] **Step 1: Force LF line endings**

Create `.gitattributes` at the repo root:

```
* text=auto eol=lf
*.png binary
*.ico binary
*.woff2 binary
```

Then renormalise what is already committed:

```bash
git add --renormalize .
```

- [ ] **Step 2: Resolve versions for the unpinned tools**

```bash
python -m pip index versions hatchling
python -m pip index versions pytest
python -m pip index versions httpx
python -m pip index versions openapi-spec-validator
```

Record the first version printed for each. The steps below call them `<HATCHLING>`, `<PYTEST>`, `<HTTPX>` and `<OSV>`. Replace them with the real numbers in every file and command.

- [ ] **Step 3: Log the dependencies before adding them**

Append to `docs/dev-notes/IMPLEMENTATION_NOTES.md` (use the next free number):

```markdown
### CC-011 · Dependency added · Phase A · 2026-09-26
- **What:** `contract/` dependencies: `fastapi==0.141.1`, `pydantic==2.13.5` (runtime); `pytest==<PYTEST>`, `httpx==<HTTPX>` (FastAPI TestClient), `openapi-spec-validator==<OSV>` (dev); `hatchling==<HATCHLING>` (build backend). Supersedes the "version recorded later" part of CC-010.
- **Why:** Brief Section 5.3 fixes fastapi and pydantic. pytest is required by step 10. httpx is required by `fastapi.testclient`. hatchling builds the flat `wallet_contract/` layout without a `src/` folder.
- **Alternatives:** `uv_build` backend (rejected: expects `src/` layout by default).
- **Affects:** `contract/pyproject.toml`, `contract/uv.lock`
- **Needs review:** No

### CC-012 · Decision · Phase A · 2026-09-26
- **What:** Root `.gitattributes` forces LF for all text files.
- **Why:** git on this machine converts to CRLF, which would make `openapi.json` and `schema.d.ts` show diffs after regeneration.
- **Alternatives:** Per-machine `core.autocrlf` setting (rejected: not versioned).
- **Affects:** Whole repository
- **Needs review:** No
```

- [ ] **Step 4: Write `contract/pyproject.toml`**

```toml
[project]
name = "wallet-contract"
version = "0.1.0"
description = "Pydantic models and the OpenAPI contract for the FYP wallet."
readme = "README.md"
requires-python = "==3.13.*"
dependencies = []

[build-system]
requires = ["hatchling==<HATCHLING>"]
build-backend = "hatchling.build"

[tool.hatch.build.targets.wheel]
packages = ["wallet_contract"]

[tool.pytest.ini_options]
testpaths = ["tests"]
```

Create `contract/.python-version` containing `3.13`. Create `contract/README.md` with the single line `# wallet-contract` (Task 9 fills it). Create `contract/wallet_contract/__init__.py`:

```python
"""Pydantic models and OpenAPI contract for the FYP wallet."""
```

Create an empty `contract/tests/__init__.py`.

- [ ] **Step 5: Add dependencies with exact pins**

From `contract/`:

```bash
uv add fastapi==0.141.1 pydantic==2.13.5
uv add --dev pytest==<PYTEST> httpx==<HTTPX> openapi-spec-validator==<OSV>
```

Open `pyproject.toml` and confirm every entry uses `==`. If `uv` wrote `>=`, edit it to `==` and run `uv lock`.

- [ ] **Step 6: Verify the skeleton**

```bash
uv run python -c "import wallet_contract, fastapi, pydantic; print(fastapi.__version__, pydantic.VERSION)"
uv run pytest
```

Expected: prints `0.141.1 2.13.5`. pytest exits 5 with "no tests ran", which is expected at this point.

- [ ] **Step 7: Commit**

```bash
git add .gitattributes contract docs/dev-notes/IMPLEMENTATION_NOTES.md
git add --renormalize .
git commit -m "phase-a/1: create contract uv project with pinned dependencies

Co-Authored-By: Claude <claude@anthropic.com>"
```

---

### Task 2: Money types (brief step 2)

**Files:**
- Create: `contract/wallet_contract/money.py`
- Test: `contract/tests/test_money.py`

**Interfaces:**
- Produces: `MoneyIn`, `MoneyOut` (both `Annotated[Decimal, ...]`), `PositiveMoneyIn`, constants `MONEY_IN_PATTERN`, `MONEY_OUT_PATTERN`.

- [ ] **Step 1: Write the failing tests**

`contract/tests/test_money.py`:

```python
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
```

- [ ] **Step 2: Run to verify failure**

Run: `uv run pytest tests/test_money.py -v`
Expected: collection error, `ModuleNotFoundError: No module named 'wallet_contract.money'`.

- [ ] **Step 3: Implement `money.py`**

```python
"""Money types for the wallet contract.

Money is a decimal string on the wire in both directions. It is never a float,
because a float cannot hold 0.10 exactly and the research measures money
movements that must reconcile to the sen.
"""

import re
from decimal import Decimal
from typing import Annotated, Any

from pydantic import AfterValidator, PlainSerializer, PlainValidator, WithJsonSchema

MONEY_IN_PATTERN = r"^(0|[1-9]\d{0,14})(\.\d{1,2})?$"
MONEY_OUT_PATTERN = r"^(0|[1-9]\d{0,14})\.\d{4}$"

_MONEY_IN_RE = re.compile(MONEY_IN_PATTERN)
# Accepted when a MoneyOut value arrives as a string (internal N1 calls).
_MONEY_OUT_INPUT_RE = re.compile(r"^(0|[1-9]\d{0,14})(\.\d{1,4})?$")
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
```

- [ ] **Step 4: Run to verify pass**

Run: `uv run pytest tests/test_money.py -v`
Expected: all tests PASS. If `test_both_types_are_strings_in_both_schema_modes` fails for `positive_in` because the `AfterValidator` changed the schema, move `WithJsonSchema` to the outermost position of `PositiveMoneyIn` (`Annotated[MoneyIn, AfterValidator(...), WithJsonSchema({...same dict as MoneyIn...})]`) and re-run.

- [ ] **Step 5: Log and commit**

Append to the notes:

```markdown
### CC-013 · Decision · Phase A · 2026-09-26
- **What:** `MoneyOut` accepts only a `Decimal` or a decimal string with up to 4 places. It rejects ints, floats, bools, NaN, negatives (including `-0`) and Decimals with more than 4 places instead of rounding them.
- **Why:** Silent rounding would hide a bug in a real service. The string path lets `MoneyOut` also type the internal N1 payload, where amounts arrive as `"250.0000"`.
- **Alternatives:** Quantize and accept anything (rejected: hides precision loss).
- **Affects:** `contract/wallet_contract/money.py`
- **Needs review:** No
```

```bash
git add contract/wallet_contract/money.py contract/tests/test_money.py docs/dev-notes/IMPLEMENTATION_NOTES.md
git commit -m "phase-a/2: add MoneyIn and MoneyOut string money types

Co-Authored-By: Claude <claude@anthropic.com>"
```

---

### Task 3: Error envelope and response helper (brief step 3)

**Files:**
- Create: `contract/wallet_contract/errors.py`, `contract/wallet_contract/responses.py`
- Test: `contract/tests/test_errors.py`

**Interfaces:**
- Produces: `ErrorCode` (StrEnum), `ErrorBody`, `ErrorEnvelope`, `RETRYABLE: dict[ErrorCode, bool]`, `make_error(code: ErrorCode, message: str, request_id: str | None = None) -> ErrorEnvelope`, `error_responses(codes_by_status: dict[int, list[ErrorCode]]) -> dict[int | str, dict[str, Any]]`.

- [ ] **Step 1: Write the failing tests**

`contract/tests/test_errors.py`:

```python
import pytest
from pydantic import ValidationError

from wallet_contract.errors import RETRYABLE, ErrorCode, ErrorEnvelope, make_error
from wallet_contract.responses import error_responses

EXPECTED_CODES = {
    "VALIDATION_ERROR",
    "SAME_ACCOUNT",
    "CURRENCY_MISMATCH",
    "INSUFFICIENT_FUNDS",
    "ACCOUNT_NOT_FOUND",
    "TRANSACTION_NOT_FOUND",
    "IDEMPOTENCY_CONFLICT",
    "DB_UNAVAILABLE",
    "UPSTREAM_UNAVAILABLE",
    "INTERNAL_ERROR",
}


def test_error_codes_match_screens_2_2_plus_cc_004() -> None:
    assert {c.value for c in ErrorCode} == EXPECTED_CODES


def test_every_code_has_a_retryable_flag() -> None:
    assert set(RETRYABLE) == set(ErrorCode)
    assert RETRYABLE[ErrorCode.DB_UNAVAILABLE] is True
    assert RETRYABLE[ErrorCode.UPSTREAM_UNAVAILABLE] is True
    assert RETRYABLE[ErrorCode.INSUFFICIENT_FUNDS] is False


def test_make_error_produces_the_envelope_shape() -> None:
    body = make_error(ErrorCode.DB_UNAVAILABLE, "Database unavailable.", request_id="req-1")
    assert body.model_dump(mode="json") == {
        "error": {
            "code": "DB_UNAVAILABLE",
            "message": "Database unavailable.",
            "retryable": True,
            "request_id": "req-1",
        }
    }


def test_make_error_generates_a_request_id_when_missing() -> None:
    body = make_error(ErrorCode.INTERNAL_ERROR, "x")
    assert len(body.error.request_id) == 32


def test_envelope_rejects_unknown_codes() -> None:
    with pytest.raises(ValidationError):
        ErrorEnvelope.model_validate(
            {"error": {"code": "NOPE", "message": "", "retryable": False, "request_id": "r"}}
        )


def test_error_responses_always_adds_500_and_lists_codes() -> None:
    responses = error_responses({503: [ErrorCode.DB_UNAVAILABLE, ErrorCode.UPSTREAM_UNAVAILABLE]})
    assert set(responses) == {503, 500}
    assert responses[503]["model"] is ErrorEnvelope
    assert "DB_UNAVAILABLE, UPSTREAM_UNAVAILABLE" in responses[503]["description"]
    assert "INTERNAL_ERROR" in responses[500]["description"]
```

- [ ] **Step 2: Run to verify failure**

Run: `uv run pytest tests/test_errors.py -v`
Expected: `ModuleNotFoundError: No module named 'wallet_contract.errors'`.

- [ ] **Step 3: Implement `errors.py`**

```python
"""Error envelope shared by every public endpoint."""

import uuid
from enum import StrEnum

from pydantic import BaseModel, Field


class ErrorCode(StrEnum):
    """Codes from SCREENS.md Section 2.2, plus TRANSACTION_NOT_FOUND and INTERNAL_ERROR (CC-004)."""

    VALIDATION_ERROR = "VALIDATION_ERROR"
    SAME_ACCOUNT = "SAME_ACCOUNT"
    CURRENCY_MISMATCH = "CURRENCY_MISMATCH"
    INSUFFICIENT_FUNDS = "INSUFFICIENT_FUNDS"
    ACCOUNT_NOT_FOUND = "ACCOUNT_NOT_FOUND"
    TRANSACTION_NOT_FOUND = "TRANSACTION_NOT_FOUND"
    IDEMPOTENCY_CONFLICT = "IDEMPOTENCY_CONFLICT"
    DB_UNAVAILABLE = "DB_UNAVAILABLE"
    UPSTREAM_UNAVAILABLE = "UPSTREAM_UNAVAILABLE"
    INTERNAL_ERROR = "INTERNAL_ERROR"


# "retryable" tells a person that trying again later may work. It never
# licenses an automatic retry: nothing in any layer retries by itself.
RETRYABLE: dict[ErrorCode, bool] = {
    ErrorCode.VALIDATION_ERROR: False,
    ErrorCode.SAME_ACCOUNT: False,
    ErrorCode.CURRENCY_MISMATCH: False,
    ErrorCode.INSUFFICIENT_FUNDS: False,
    ErrorCode.ACCOUNT_NOT_FOUND: False,
    ErrorCode.TRANSACTION_NOT_FOUND: False,
    ErrorCode.IDEMPOTENCY_CONFLICT: False,
    ErrorCode.DB_UNAVAILABLE: True,
    ErrorCode.UPSTREAM_UNAVAILABLE: True,
    ErrorCode.INTERNAL_ERROR: False,
}


class ErrorBody(BaseModel):
    code: ErrorCode
    message: str = Field(description="Human-readable summary. Not for display without mapping.")
    retryable: bool = Field(description="True when a manual retry later may succeed. Never retry automatically.")
    request_id: str = Field(description="Correlates the response with server logs.")


class ErrorEnvelope(BaseModel):
    error: ErrorBody


def make_error(code: ErrorCode, message: str, request_id: str | None = None) -> ErrorEnvelope:
    """Build an envelope with the standard retryable flag for the code."""
    return ErrorEnvelope(
        error=ErrorBody(
            code=code,
            message=message,
            retryable=RETRYABLE[code],
            request_id=request_id or uuid.uuid4().hex,
        )
    )
```

- [ ] **Step 4: Implement `responses.py`**

```python
"""Builds the `responses=` dict for a route so every error uses the envelope."""

from typing import Any

from wallet_contract.errors import ErrorCode, ErrorEnvelope


def error_responses(codes_by_status: dict[int, list[ErrorCode]]) -> dict[int | str, dict[str, Any]]:
    """Map each status to the envelope model. A 500 INTERNAL_ERROR is always added."""
    merged = {**codes_by_status, 500: [ErrorCode.INTERNAL_ERROR]}
    return {
        status: {
            "model": ErrorEnvelope,
            "description": "Error envelope. Codes: " + ", ".join(code.value for code in codes),
        }
        for status, codes in merged.items()
    }
```

- [ ] **Step 5: Run to verify pass**

Run: `uv run pytest -v`
Expected: all tests in `test_money.py` and `test_errors.py` PASS.

- [ ] **Step 6: Commit**

```bash
git add contract/wallet_contract/errors.py contract/wallet_contract/responses.py contract/tests/test_errors.py
git commit -m "phase-a/3: add error envelope, codes and response helper

Co-Authored-By: Claude <claude@anthropic.com>"
```

---

### Task 4: Endpoint models (brief step 4, G1 to G9)

**Files:**
- Create: `contract/wallet_contract/pagination.py`, `contract/wallet_contract/models/__init__.py` (empty), `accounts.py`, `transactions.py`, `query.py`, `notifications.py`, `loadgen.py`, `status.py` under `contract/wallet_contract/models/`
- Test: `contract/tests/test_models.py`

**Interfaces:**
- Consumes: `MoneyIn`, `MoneyOut`, `PositiveMoneyIn` from `wallet_contract.money`.
- Produces:
  - `pagination.Page[T]` with `items: list[T]`, `next_cursor: str | None`.
  - `accounts`: `AccountCreate(id: UUID4 | None, owner_name: str, currency: Literal["MYR"])`, `Account(id, owner_name, currency, balance: MoneyOut, created_at, updated_at)`.
  - `transactions`: `TransferCreate(id: UUID4, from_account_id, to_account_id, amount: PositiveMoneyIn, reference: str | None)`, `Transfer(id, from_account_id, to_account_id, amount, reference, from_balance_after, updated_at, created_at)`, `TopUpCreate(id: UUID4, account_id, amount: TopUpAmount)`, `TopUp(id, account_id, amount, balance_after, updated_at, created_at)`, `TransactionKind`, `Transaction(id, kind, from_account_id: UUID | None, to_account_id, amount, reference, created_at)`, `TOPUP_CAP = Decimal("10000.00")`.
  - `query`: `AccountSummary`, `AccountSummaryPage`, `HistoryDirection`, `DirectionFilter`, `HistoryRow`, `HistoryPage`, `MonthSummary`, `Recipient`, `RecipientList`, `MONTH_PATTERN`.
  - `notifications`: `Notification`, `NotificationPage` (adds `unread_count`), `MarkReadRequest(account_id, up_to_id)`, `MarkReadResult(account_id, unread_count)`.
  - `loadgen`: `RunState`, `LoadgenStatus(state, run_id, ends_at, checked_at)`.
  - `status`: `ServiceName`, `DbRole`, `ServiceStatus(service, db_reachable, db_role, latency_ms, checked_at)`.

- [ ] **Step 1: Write the failing tests**

`contract/tests/test_models.py`:

```python
import uuid
from datetime import UTC, datetime
from decimal import Decimal

import pytest
from pydantic import ValidationError

from wallet_contract.models.accounts import Account, AccountCreate
from wallet_contract.models.loadgen import LoadgenStatus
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
```

- [ ] **Step 2: Run to verify failure**

Run: `uv run pytest tests/test_models.py -v`
Expected: `ModuleNotFoundError: No module named 'wallet_contract.models'`.

- [ ] **Step 3: Implement `pagination.py`**

```python
"""Cursor pagination shape shared by Q1, Q3 and N2 (CC-007)."""

from typing import Generic, TypeVar

from pydantic import BaseModel, Field

T = TypeVar("T")


class Page(BaseModel, Generic[T]):
    """Subclass with a concrete name (for example `HistoryPage(Page[HistoryRow])`) so generated types stay readable."""

    items: list[T]
    next_cursor: str | None = Field(description="Opaque cursor for the next page. Null on the last page.")
```

- [ ] **Step 4: Implement `models/accounts.py`**

```python
"""Account Service models: A1, A2. Q2 also returns `Account`."""

from typing import Annotated, Literal

from pydantic import UUID4, AwareDatetime, BaseModel, ConfigDict, Field, StringConstraints
from uuid import UUID

from wallet_contract.money import MoneyOut

OwnerName = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=80)]


class AccountCreate(BaseModel):
    """A1 request body."""

    model_config = ConfigDict(extra="forbid")

    id: UUID4 | None = None
    owner_name: OwnerName
    currency: Literal["MYR"] = "MYR"


class Account(BaseModel):
    """A1 and A2 response (primary), Q2 response (replica)."""

    id: UUID
    owner_name: str
    currency: Literal["MYR"]
    balance: MoneyOut
    created_at: AwareDatetime
    updated_at: AwareDatetime = Field(description="Last balance change. Read-your-writes compares this value.")
```

- [ ] **Step 5: Implement `models/transactions.py`**

```python
"""Transaction Service models: T1, T2, T3. Q4 also returns `Transaction`."""

from decimal import Decimal
from enum import StrEnum
from typing import Annotated
from uuid import UUID

from pydantic import UUID4, AfterValidator, AwareDatetime, BaseModel, ConfigDict, Field

from wallet_contract.money import MoneyOut, PositiveMoneyIn

TOPUP_CAP = Decimal("10000.00")


def _within_topup_cap(value: Decimal) -> Decimal:
    if value > TOPUP_CAP:
        raise ValueError("top-up amount must not exceed 10000.00")
    return value


TopUpAmount = Annotated[PositiveMoneyIn, AfterValidator(_within_topup_cap)]


class TransferCreate(BaseModel):
    """T1 request body."""

    model_config = ConfigDict(extra="forbid")

    id: UUID4
    from_account_id: UUID
    to_account_id: UUID
    amount: PositiveMoneyIn
    reference: str | None = Field(default=None, max_length=140)


class Transfer(BaseModel):
    """T1 response."""

    id: UUID
    from_account_id: UUID
    to_account_id: UUID
    amount: MoneyOut
    reference: str | None
    from_balance_after: MoneyOut
    updated_at: AwareDatetime = Field(description="The sending account's updated_at after the commit.")
    created_at: AwareDatetime


class TopUpCreate(BaseModel):
    """T2 request body."""

    model_config = ConfigDict(extra="forbid")

    id: UUID4
    account_id: UUID
    amount: TopUpAmount


class TopUp(BaseModel):
    """T2 response. `updated_at` added by G1."""

    id: UUID
    account_id: UUID
    amount: MoneyOut
    balance_after: MoneyOut
    updated_at: AwareDatetime = Field(description="The account's updated_at after the commit.")
    created_at: AwareDatetime


class TransactionKind(StrEnum):
    TRANSFER = "transfer"
    TOPUP = "topup"


class Transaction(BaseModel):
    """T3 response (primary) and Q4 response (replica). Covers transfers and top-ups (CC-008)."""

    id: UUID
    kind: TransactionKind
    from_account_id: UUID | None = Field(description="Null for a top-up.")
    to_account_id: UUID
    amount: MoneyOut
    reference: str | None
    created_at: AwareDatetime
```

- [ ] **Step 6: Implement `models/query.py`**

```python
"""Query Service models: Q1, Q3, Q5, Q7. All read from the replica."""

from enum import StrEnum
from typing import Literal
from uuid import UUID

from pydantic import AwareDatetime, BaseModel, Field

from wallet_contract.money import MoneyOut
from wallet_contract.pagination import Page

MONTH_PATTERN = r"^\d{4}-(0[1-9]|1[0-2])$"


class AccountSummary(BaseModel):
    id: UUID
    owner_name: str
    currency: Literal["MYR"]


class AccountSummaryPage(Page[AccountSummary]):
    """Q1 response."""


class HistoryDirection(StrEnum):
    SENT = "sent"
    RECEIVED = "received"
    TOPUP = "topup"


class DirectionFilter(StrEnum):
    """Q3 `direction` query value. Omitted means all rows. `received` excludes top-ups (CC-015)."""

    SENT = "sent"
    RECEIVED = "received"


class HistoryRow(BaseModel):
    """One Q3 row, from the point of view of the requested account (G2)."""

    id: UUID
    direction: HistoryDirection
    counterparty_id: UUID | None = Field(description="Null for a top-up.")
    counterparty_name: str | None = Field(description="Null for a top-up.")
    amount: MoneyOut
    reference: str | None
    created_at: AwareDatetime


class HistoryPage(Page[HistoryRow]):
    """Q3 response."""


class MonthSummary(BaseModel):
    """Q5 response. Month boundaries are computed in Asia/Kuala_Lumpur (G5)."""

    account_id: UUID
    month: str = Field(pattern=MONTH_PATTERN, examples=["2026-09"])
    money_in: MoneyOut
    money_out: MoneyOut
    time_zone: Literal["Asia/Kuala_Lumpur"] = "Asia/Kuala_Lumpur"


class Recipient(BaseModel):
    account_id: UUID
    owner_name: str
    last_sent_at: AwareDatetime


class RecipientList(BaseModel):
    """Q7 response. Most recent first, not paginated."""

    items: list[Recipient]
```

- [ ] **Step 7: Implement `models/notifications.py`**

```python
"""Notification Service public models: N2, N3."""

from uuid import UUID

from pydantic import AwareDatetime, BaseModel, ConfigDict, Field

from wallet_contract.money import MoneyOut
from wallet_contract.pagination import Page


class Notification(BaseModel):
    id: UUID
    account_id: UUID
    transaction_id: UUID
    message: str
    amount: MoneyOut
    read: bool
    created_at: AwareDatetime


class NotificationPage(Page[Notification]):
    """N2 response. Newest first. `unread_count` added by G3."""

    unread_count: int = Field(ge=0)


class MarkReadRequest(BaseModel):
    """N3 body. Marks read every notification for the account created at or before `up_to_id` (CC-016)."""

    model_config = ConfigDict(extra="forbid")

    account_id: UUID
    up_to_id: UUID


class MarkReadResult(BaseModel):
    account_id: UUID
    unread_count: int = Field(ge=0)
```

- [ ] **Step 8: Implement `models/loadgen.py` and `models/status.py`**

`models/loadgen.py`:

```python
"""L1 model. The Load Generator answers from memory and never touches a database (G8)."""

from enum import StrEnum

from pydantic import AwareDatetime, BaseModel


class RunState(StrEnum):
    IDLE = "idle"
    RUNNING = "running"


class LoadgenStatus(BaseModel):
    state: RunState
    run_id: str | None
    ends_at: AwareDatetime | None
    checked_at: AwareDatetime
```

`models/status.py`:

```python
"""S1 model (G7). Served at GET /api/status/{service} (G9)."""

from enum import StrEnum

from pydantic import AwareDatetime, BaseModel, Field


class ServiceName(StrEnum):
    ACCOUNT = "account"
    TRANSACTION = "transaction"
    QUERY = "query"
    NOTIFICATION = "notification"


class DbRole(StrEnum):
    PRIMARY = "primary"
    REPLICA = "replica"
    UNKNOWN = "unknown"


class ServiceStatus(BaseModel):
    service: ServiceName
    db_reachable: bool
    db_role: DbRole
    latency_ms: int | None = Field(ge=0, description="Null when the database did not answer.")
    checked_at: AwareDatetime
```

Create an empty `contract/wallet_contract/models/__init__.py`.

- [ ] **Step 9: Run to verify pass**

Run: `uv run pytest -v`
Expected: all tests PASS.

- [ ] **Step 10: Log and commit**

Append to the notes:

```markdown
### CC-014 · Decision · Phase A · 2026-09-26
- **What:** Request models use `extra="forbid"`. Path parameters are named `account_id` and `transaction_id` instead of `id`. `owner_name` is trimmed, then must be 1 to 80 characters.
- **Why:** Unknown fields in a money request are more likely a client bug than intent. Named path parameters read clearly in generated `openapi-fetch` calls. A whitespace-only name would pass a plain length check.
- **Alternatives:** Ignore extra fields (Pydantic default).
- **Affects:** `contract/wallet_contract/models/`
- **Needs review:** No

### CC-015 · Assumption · Phase A · 2026-09-26
- **What:** The Q3 `direction` filter takes `sent` or `received`. Omitted means all rows. `received` excludes top-ups, so top-ups appear only on the All tab.
- **Why:** SCREENS.md 4.4 has All, Sent and Received tabs and a separate top-up badge, but does not say where top-ups belong.
- **Alternatives:** Count top-ups as received.
- **Affects:** `DirectionFilter`, Phase C activity tabs
- **Needs review:** Yes

### CC-016 · Decision · Phase A · 2026-09-26
- **What:** N3 takes `{ account_id, up_to_id }` and marks read every notification for that account created at or before `up_to_id`. An unknown `up_to_id` returns 422 `VALIDATION_ERROR`. It returns the new `unread_count`.
- **Why:** SCREENS.md 4.6 says N3 is called with the newest ID shown. UUIDs do not sort, so the server orders by the row's `created_at`.
- **Alternatives:** A list of IDs to mark (rejected: grows with the page).
- **Affects:** `MarkReadRequest`, `MarkReadResult`
- **Needs review:** No

### CC-017 · Decision · Phase A · 2026-09-26
- **What:** T2 documents 503 `UPSTREAM_UNAVAILABLE` as well as `DB_UNAVAILABLE`, on the assumption that a top-up also runs the Account Service existence check.
- **Why:** Keeps T1 and T2 symmetric, so the shared outcome model needs no special case.
- **Alternatives:** T2 lists only `DB_UNAVAILABLE`.
- **Affects:** T2 route responses
- **Needs review:** Yes
```

```bash
git add contract/wallet_contract/pagination.py contract/wallet_contract/models contract/tests/test_models.py docs/dev-notes/IMPLEMENTATION_NOTES.md
git commit -m "phase-a/4: add endpoint models grouped by service with G1 to G9

Co-Authored-By: Claude <claude@anthropic.com>"
```

---

### Task 5: Internal N1 model (brief step 5)

**Files:**
- Create: `contract/wallet_contract/models/internal.py`
- Test: `contract/tests/test_internal.py`

**Interfaces:**
- Consumes: `MoneyOut`.
- Produces: `NotificationCreate(transaction_id: UUID, account_id: UUID, message: str, amount: MoneyOut)`, `N1_PATH = "/internal/notifications"`. Task 7 asserts this path is absent from the public spec.

- [ ] **Step 1: Write the failing test**

`contract/tests/test_internal.py`:

```python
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
    import json

    with pytest.raises(ValidationError):
        NotificationCreate.model_validate_json(json.dumps(_body(250)))


def test_n1_path_is_internal() -> None:
    assert N1_PATH.startswith("/internal/")
```

- [ ] **Step 2: Run to verify failure**

Run: `uv run pytest tests/test_internal.py -v`
Expected: `ModuleNotFoundError: No module named 'wallet_contract.models.internal'`.

- [ ] **Step 3: Implement `models/internal.py`**

```python
"""N1: POST /internal/notifications, called by the Transaction Service after it
has returned 201. Excluded from the public OpenAPI file. The call uses a 2s
timeout, no retry, and a failure only increments notifications_dropped_total.
"""

from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field

from wallet_contract.money import MoneyOut

N1_PATH = "/internal/notifications"


class NotificationCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    transaction_id: UUID
    account_id: UUID = Field(description="The account that receives the notification.")
    message: str = Field(min_length=1, max_length=280)
    amount: MoneyOut
```

- [ ] **Step 4: Run to verify pass**

Run: `uv run pytest -v`
Expected: all PASS.

- [ ] **Step 5: Commit**

```bash
git add contract/wallet_contract/models/internal.py contract/tests/test_internal.py
git commit -m "phase-a/5: add internal N1 notification model

Co-Authored-By: Claude <claude@anthropic.com>"
```

---

### Task 6: Idempotency descriptions (brief step 6)

**Files:**
- Create: `contract/wallet_contract/idempotency.py`
- Modify: `contract/wallet_contract/models/accounts.py` (`AccountCreate.id`), `contract/wallet_contract/models/transactions.py` (`TransferCreate.id`, `TopUpCreate.id`)
- Test: `contract/tests/test_idempotency.py`

**Interfaces:**
- Produces: `IDEMPOTENCY_RULE: str`, `ACCOUNT_ID_NOTE: str`. Task 7 uses both as route descriptions.

- [ ] **Step 1: Write the failing test**

`contract/tests/test_idempotency.py`:

```python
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
```

- [ ] **Step 2: Run to verify failure**

Run: `uv run pytest tests/test_idempotency.py -v`
Expected: FAIL with `KeyError: 'description'`.

- [ ] **Step 3: Implement `idempotency.py`**

```python
"""Idempotency rule text for T1, T2 and A1 (brief Section 6.1 step 6)."""

IDEMPOTENCY_RULE = (
    "Client-generated UUIDv4. A repeated request with the same id and the same payload "
    "returns 200 and the original result, and writes nothing. A repeated request with the "
    "same id and a different payload returns 409 IDEMPOTENCY_CONFLICT."
)

ACCOUNT_ID_NOTE = (
    IDEMPOTENCY_RULE
    + " Optional (G4). Without it, a timeout followed by a second attempt can create a duplicate account."
)
```

- [ ] **Step 4: Apply the descriptions**

In `models/transactions.py`, add the import `from wallet_contract.idempotency import IDEMPOTENCY_RULE` and change both `id` fields:

```python
    id: UUID4 = Field(description=IDEMPOTENCY_RULE)
```

In `models/accounts.py`, add `from wallet_contract.idempotency import ACCOUNT_ID_NOTE` and change:

```python
    id: UUID4 | None = Field(default=None, description=ACCOUNT_ID_NOTE)
```

- [ ] **Step 5: Run to verify pass**

Run: `uv run pytest -v`
Expected: all PASS.

- [ ] **Step 6: Commit**

```bash
git add contract/wallet_contract/idempotency.py contract/wallet_contract/models contract/tests/test_idempotency.py
git commit -m "phase-a/6: document idempotency rule on T1, T2 and A1

Co-Authored-By: Claude <claude@anthropic.com>"
```

---

### Task 7: Stub FastAPI app (brief step 7)

**Files:**
- Create: `contract/wallet_contract/app.py`, `contract/tests/conftest.py`
- Test: `contract/tests/test_app.py`

**Interfaces:**
- Consumes: all models, `error_responses`, `make_error`, `ErrorCode`, `IDEMPOTENCY_RULE`, `ACCOUNT_ID_NOTE`, `N1_PATH`.
- Produces: `wallet_contract.app.app` (FastAPI instance). Task 8 calls `app.openapi()`. Fixture `openapi_spec` (dict) in `conftest.py`.

- [ ] **Step 1: Write the fixture and failing tests**

`contract/tests/conftest.py`:

```python
import copy
from typing import Any

import pytest

from wallet_contract.app import app


@pytest.fixture(scope="session")
def openapi_spec() -> dict[str, Any]:
    # Deep copy so no test can mutate FastAPI's cached schema.
    return copy.deepcopy(app.openapi())
```

`contract/tests/test_app.py`:

```python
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
```

- [ ] **Step 2: Run to verify failure**

Run: `uv run pytest tests/test_app.py -v`
Expected: `ModuleNotFoundError: No module named 'wallet_contract.app'` (raised from `conftest.py`).

- [ ] **Step 3: Implement `app.py`**

```python
"""Stub FastAPI app. Emits the public OpenAPI contract; every route returns 501.

Not included: /internal/* (N1), /healthz and /metrics. Those belong to the real
services and are not part of the UI contract.
"""

from datetime import date
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, FastAPI, Query, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse, Response

from wallet_contract.errors import ErrorCode, make_error
from wallet_contract.idempotency import ACCOUNT_ID_NOTE, IDEMPOTENCY_RULE
from wallet_contract.models.accounts import Account, AccountCreate
from wallet_contract.models.loadgen import LoadgenStatus
from wallet_contract.models.notifications import MarkReadRequest, MarkReadResult, NotificationPage
from wallet_contract.models.query import (
    MONTH_PATTERN,
    AccountSummaryPage,
    DirectionFilter,
    HistoryPage,
    MonthSummary,
    RecipientList,
)
from wallet_contract.models.status import ServiceName, ServiceStatus
from wallet_contract.models.transactions import TopUp, TopUpCreate, Transaction, Transfer, TransferCreate
from wallet_contract.responses import error_responses

E = ErrorCode

app = FastAPI(
    title="Wallet API",
    version="0.1.0",
    description="Public contract for the FYP wallet UI. Money is always a decimal string.",
)


class CsvResponse(Response):
    media_type = "text/csv"


@app.exception_handler(RequestValidationError)
async def validation_error_handler(_request: Request, exc: RequestValidationError) -> JSONResponse:
    # Replace FastAPI's default 422 body with the shared envelope.
    message = "; ".join(
        f"{'.'.join(str(part) for part in err['loc'])}: {err['msg']}" for err in exc.errors()
    )
    envelope = make_error(E.VALIDATION_ERROR, message or "Request validation failed.")
    return JSONResponse(status_code=422, content=envelope.model_dump(mode="json"))


def not_implemented() -> JSONResponse:
    """Every stub route returns this. 501 is deliberately not documented (CC-018)."""
    envelope = make_error(E.INTERNAL_ERROR, "Not implemented. This is the contract stub.")
    return JSONResponse(status_code=501, content=envelope.model_dump(mode="json"))


def _repeat(model: type, what: str) -> dict[int | str, dict[str, object]]:
    return {200: {"model": model, "description": f"Idempotent repeat. Returns the original {what}."}}


Limit20 = Annotated[int, Query(ge=1, le=100)]

# ---- Account Service ---------------------------------------------------------
accounts = APIRouter(prefix="/api/accounts", tags=["accounts"])


@accounts.post(
    "",
    status_code=201,
    response_model=Account,
    description="A1. Open an account. " + ACCOUNT_ID_NOTE,
    responses={
        **_repeat(Account, "account"),
        **error_responses({409: [E.IDEMPOTENCY_CONFLICT], 422: [E.VALIDATION_ERROR], 503: [E.DB_UNAVAILABLE]}),
    },
)
async def create_account(body: AccountCreate) -> JSONResponse:
    return not_implemented()


@accounts.get(
    "/{account_id}",
    response_model=Account,
    description="A2. Read an account from the primary.",
    responses=error_responses(
        {404: [E.ACCOUNT_NOT_FOUND], 422: [E.VALIDATION_ERROR], 503: [E.DB_UNAVAILABLE]}
    ),
)
async def get_account(account_id: UUID) -> JSONResponse:
    return not_implemented()


# ---- Transaction Service -----------------------------------------------------
transactions = APIRouter(prefix="/api", tags=["transactions"])


@transactions.post(
    "/transfers",
    status_code=201,
    response_model=Transfer,
    description=(
        "T1. One database transaction on the primary: deduct, credit and record together. "
        "Rejected attempts write nothing. " + IDEMPOTENCY_RULE
    ),
    responses={
        **_repeat(Transfer, "transfer"),
        **error_responses(
            {
                404: [E.ACCOUNT_NOT_FOUND],
                409: [E.IDEMPOTENCY_CONFLICT],
                422: [E.VALIDATION_ERROR, E.SAME_ACCOUNT, E.CURRENCY_MISMATCH, E.INSUFFICIENT_FUNDS],
                503: [E.DB_UNAVAILABLE, E.UPSTREAM_UNAVAILABLE],
            }
        ),
    },
)
async def create_transfer(body: TransferCreate) -> JSONResponse:
    return not_implemented()


@transactions.post(
    "/topups",
    status_code=201,
    response_model=TopUp,
    description="T2. Add money to one account, at most 10000.00 per top-up. " + IDEMPOTENCY_RULE,
    responses={
        **_repeat(TopUp, "top-up"),
        **error_responses(
            {
                404: [E.ACCOUNT_NOT_FOUND],
                409: [E.IDEMPOTENCY_CONFLICT],
                422: [E.VALIDATION_ERROR],
                503: [E.DB_UNAVAILABLE, E.UPSTREAM_UNAVAILABLE],
            }
        ),
    },
)
async def create_topup(body: TopUpCreate) -> JSONResponse:
    return not_implemented()


@transactions.get(
    "/transactions/{transaction_id}",
    response_model=Transaction,
    description=(
        "T3. Read a transfer or top-up from the primary. Used by 'Check status'. "
        "404 means the transaction was never committed."
    ),
    responses=error_responses(
        {404: [E.TRANSACTION_NOT_FOUND], 422: [E.VALIDATION_ERROR], 503: [E.DB_UNAVAILABLE]}
    ),
)
async def get_transaction(transaction_id: UUID) -> JSONResponse:
    return not_implemented()


# ---- Query Service (replica only) --------------------------------------------
query = APIRouter(prefix="/api/query", tags=["query"])
READ_ERRORS = {422: [E.VALIDATION_ERROR], 503: [E.DB_UNAVAILABLE]}
ACCOUNT_READ_ERRORS = {404: [E.ACCOUNT_NOT_FOUND], **READ_ERRORS}


@query.get(
    "/accounts",
    response_model=AccountSummaryPage,
    description="Q1. List accounts for the picker.",
    responses=error_responses(READ_ERRORS),
)
async def list_accounts(
    limit: Annotated[int, Query(ge=1, le=50)] = 50, cursor: str | None = None
) -> JSONResponse:
    return not_implemented()


@query.get(
    "/accounts/{account_id}",
    response_model=Account,
    description="Q2. Account and balance from the replica. May lag; compare updated_at.",
    responses=error_responses(ACCOUNT_READ_ERRORS),
)
async def query_account(account_id: UUID) -> JSONResponse:
    return not_implemented()


@query.get(
    "/accounts/{account_id}/transactions",
    response_model=HistoryPage,
    description="Q3. History, newest first. Omit direction for all rows; 'received' excludes top-ups.",
    responses=error_responses(ACCOUNT_READ_ERRORS),
)
async def query_history(
    account_id: UUID,
    direction: DirectionFilter | None = None,
    limit: Limit20 = 20,
    cursor: str | None = None,
) -> JSONResponse:
    return not_implemented()


@query.get(
    "/transactions/{transaction_id}",
    response_model=Transaction,
    description="Q4. One transaction from the replica. A just-committed one may be missing briefly.",
    responses=error_responses({404: [E.TRANSACTION_NOT_FOUND], **READ_ERRORS}),
)
async def query_transaction(transaction_id: UUID) -> JSONResponse:
    return not_implemented()


@query.get(
    "/accounts/{account_id}/summary",
    response_model=MonthSummary,
    description="Q5. Money in and out for one month. Month boundaries use Asia/Kuala_Lumpur (G5).",
    responses=error_responses(ACCOUNT_READ_ERRORS),
)
async def query_summary(
    account_id: UUID, month: Annotated[str, Query(pattern=MONTH_PATTERN)]
) -> JSONResponse:
    return not_implemented()


@query.get(
    "/accounts/{account_id}/export.csv",
    response_class=CsvResponse,
    description=(
        "Q6. CSV export, up to 10,000 rows. When truncated, the file ends with the comment line "
        "'# truncated at 10000 rows' (G6)."
    ),
    responses={200: {"description": "CSV file."}, **error_responses(ACCOUNT_READ_ERRORS)},
)
async def query_export(
    account_id: UUID,
    from_: Annotated[date, Query(alias="from")],
    to: Annotated[date, Query()],
) -> JSONResponse:
    return not_implemented()


@query.get(
    "/accounts/{account_id}/recipients",
    response_model=RecipientList,
    description="Q7. Most recent distinct recipients.",
    responses=error_responses(ACCOUNT_READ_ERRORS),
)
async def query_recipients(
    account_id: UUID, limit: Annotated[int, Query(ge=1, le=10)] = 5
) -> JSONResponse:
    return not_implemented()


# ---- Notification Service ----------------------------------------------------
notifications = APIRouter(prefix="/api/notifications", tags=["notifications"])


@notifications.get(
    "",
    response_model=NotificationPage,
    description="N2. Notifications for one account, newest first, with unread_count (G3).",
    responses=error_responses(READ_ERRORS),
)
async def list_notifications(
    account_id: UUID, limit: Limit20 = 20, cursor: str | None = None
) -> JSONResponse:
    return not_implemented()


@notifications.post(
    "/read",
    response_model=MarkReadResult,
    description="N3. Mark read every notification up to and including up_to_id.",
    responses=error_responses(READ_ERRORS),
)
async def mark_read(body: MarkReadRequest) -> JSONResponse:
    return not_implemented()


# ---- Load Generator and status -----------------------------------------------
system = APIRouter(prefix="/api", tags=["status"])


@system.get(
    "/loadgen/status",
    response_model=LoadgenStatus,
    description="L1. Run state from memory. Never touches a database (G8).",
    responses=error_responses({}),
)
async def loadgen_status() -> JSONResponse:
    return not_implemented()


@system.get(
    "/status/{service}",
    response_model=ServiceStatus,
    description=(
        "S1. Each service serves its own exact path (G9) and checks its database. "
        "A down database is reported as db_reachable false with 200."
    ),
    responses=error_responses({422: [E.VALIDATION_ERROR]}),
)
async def service_status(service: ServiceName) -> JSONResponse:
    return not_implemented()


for router in (accounts, transactions, query, notifications, system):
    app.include_router(router)
```

- [ ] **Step 4: Run to verify pass**

Run: `uv run pytest -v`
Expected: all PASS.

If `test_fastapi_default_validation_schema_is_gone` fails, find the route that still carries FastAPI's default 422 (`HTTPValidationError`) in `app.openapi()["paths"]`. Every route with a path, query or body parameter must pass a 422 entry through `error_responses`. Add it, then re-run.

- [ ] **Step 5: Log and commit**

Append to the notes:

```markdown
### CC-018 · Decision · Phase A · 2026-09-26
- **What:** Stub routes return 501 with the envelope and code `INTERNAL_ERROR`. 501 is not documented in the spec.
- **Why:** The brief asks for 501 from every route. A `NOT_IMPLEMENTED` code would leak a stub-only value into the enum the UI classifies.
- **Alternatives:** Add `NOT_IMPLEMENTED` to `ErrorCode` (rejected for the reason above).
- **Affects:** `contract/wallet_contract/app.py`
- **Needs review:** No
```

```bash
git add contract/wallet_contract/app.py contract/tests/conftest.py contract/tests/test_app.py docs/dev-notes/IMPLEMENTATION_NOTES.md
git commit -m "phase-a/7: add stub FastAPI app with documented responses

Co-Authored-By: Claude <claude@anthropic.com>"
```

---

### Task 8: Deterministic export (brief step 8)

**Files:**
- Create: `contract/scripts/export_openapi.py`, `contract/openapi.json` (generated)
- Test: `contract/tests/test_export.py`

**Interfaces:**
- Consumes: `wallet_contract.app.app`.
- Produces: CLI `python scripts/export_openapi.py [--output PATH]`, default output `contract/openapi.json`. Phase B's `gen:api` reads this file.

- [ ] **Step 1: Write the failing tests**

`contract/tests/test_export.py`:

```python
import json
import os
import subprocess
import sys
from pathlib import Path

CONTRACT_DIR = Path(__file__).resolve().parent.parent
SCRIPT = CONTRACT_DIR / "scripts" / "export_openapi.py"
COMMITTED = CONTRACT_DIR / "openapi.json"


def _export(output: Path, hash_seed: str) -> bytes:
    env = {**os.environ, "PYTHONHASHSEED": hash_seed}
    subprocess.run(
        [sys.executable, str(SCRIPT), "--output", str(output)],
        cwd=CONTRACT_DIR,
        env=env,
        check=True,
        capture_output=True,
    )
    return output.read_bytes()


def test_two_runs_give_identical_bytes(tmp_path: Path) -> None:
    first = _export(tmp_path / "a.json", "1")
    second = _export(tmp_path / "b.json", "2")
    assert first == second


def test_output_is_sorted_lf_json(tmp_path: Path) -> None:
    raw = _export(tmp_path / "spec.json", "0")
    assert b"\r" not in raw
    assert raw.endswith(b"}\n")
    text = raw.decode("utf-8")
    spec = json.loads(text)
    assert text == json.dumps(spec, sort_keys=True, indent=2, ensure_ascii=False) + "\n"


def test_committed_spec_is_up_to_date(tmp_path: Path) -> None:
    fresh = _export(tmp_path / "fresh.json", "0")
    assert COMMITTED.read_bytes() == fresh, "run: uv run python scripts/export_openapi.py"
```

- [ ] **Step 2: Run to verify failure**

Run: `uv run pytest tests/test_export.py -v`
Expected: FAIL. `subprocess.CalledProcessError` because the script does not exist.

- [ ] **Step 3: Implement `scripts/export_openapi.py`**

```python
"""Write the public OpenAPI contract to contract/openapi.json.

Output is byte-for-byte stable: sorted keys, 2-space indent, UTF-8, LF, one
trailing newline. Regenerating an unchanged contract leaves no git diff.
"""

import argparse
import json
import sys
from pathlib import Path

from wallet_contract.app import app

DEFAULT_OUTPUT = Path(__file__).resolve().parent.parent / "openapi.json"


def build_spec_text() -> str:
    return json.dumps(app.openapi(), sort_keys=True, indent=2, ensure_ascii=False) + "\n"


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, default=DEFAULT_OUTPUT)
    args = parser.parse_args(argv)
    try:
        text = build_spec_text()
        # newline="\n" stops Windows from writing CRLF.
        args.output.write_text(text, encoding="utf-8", newline="\n")
    except (OSError, TypeError, ValueError) as exc:
        print(f"export failed: {exc}", file=sys.stderr)
        return 1
    print(f"wrote {args.output}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
```

- [ ] **Step 4: Generate the committed spec**

```bash
uv run python scripts/export_openapi.py
```

Expected: `wrote ...\contract\openapi.json`.

- [ ] **Step 5: Run to verify pass**

Run: `uv run pytest -v`
Expected: all PASS.

- [ ] **Step 6: Check the no-diff rule by hand**

```bash
git add contract/openapi.json
uv run python scripts/export_openapi.py
git status --porcelain contract/openapi.json
```

Expected: the status line shows `A ` (staged, no second modification column). No ` M`.

- [ ] **Step 7: Commit**

```bash
git add contract/scripts/export_openapi.py contract/openapi.json contract/tests/test_export.py
git commit -m "phase-a/8: add deterministic OpenAPI export and generated spec

Co-Authored-By: Claude <claude@anthropic.com>"
```

---

### Task 9: Contract README (brief step 9)

**Files:**
- Modify: `contract/README.md`

**Interfaces:** none.

- [ ] **Step 1: Write `contract/README.md`**

````markdown
# wallet-contract

Pydantic models and the public OpenAPI contract for the FYP wallet. The UI generates its types from `openapi.json`. Nobody writes API types by hand.

## Regenerate the spec

From `contract/`:

```bash
uv sync
uv run pytest
uv run python scripts/export_openapi.py
```

Commit `openapi.json` with the model change that caused it. Running the export on an unchanged contract leaves no git diff. `tests/test_export.py` fails if the committed file is stale. After regenerating, run `npm run gen:api` in `frontend/`.

## Contract rules

1. Money is a decimal string on the wire. Requests accept up to 2 decimal places (`"250.50"`). Responses always carry 4 (`"250.5000"`), matching `NUMERIC(19,4)`. JSON numbers are rejected.
2. Every error uses one envelope: `{ "error": { "code", "message", "retryable", "request_id" } }`. The codes are listed in `wallet_contract/errors.py`.
3. `retryable: true` means a person may try again later. It never allows an automatic retry.
4. Lists use `{ "items": [...], "next_cursor": "..." | null }`.
5. `/internal/*`, `/healthz` and `/metrics` are not in the public spec.

## Rules for the real services

These are settled. The real services must follow them.

1. A transfer is one database transaction on the primary: deduct, credit and record together. The Account Service call before it is a read-only existence check.
2. Rejected attempts write nothing. Every `transactions` row is a committed money movement. There are no `pending` or `failed` statuses. Top-ups are rows too, so T3 finds both.
3. Transfer, top-up and account IDs are client-generated UUIDv4 values. A repeated request with the same ID and the same payload returns 200 and the original result. With a different payload it returns 409 `IDEMPOTENCY_CONFLICT`.
4. There are no automatic retries anywhere on the write path. Timeouts: UI requests 5s, service to service 2s, database connect 2s, `statement_timeout` 3s.
5. N1 runs after the response. The Transaction Service commits, returns 201, and then calls `POST /internal/notifications` through FastAPI `BackgroundTasks` with a 2s timeout and no retry. A failure is logged and counted in `notifications_dropped_total`. It never changes the transfer result. A notification lost between commit and call is an accepted limitation, stated in the methodology.
6. Query endpoints read from the replica only. T3 reads from the primary.
7. L1 (`/api/loadgen/status`) never touches a database.
8. `/healthz` never touches a database. Connection pool pre-ping is allowed and is stated in the methodology.
9. All timestamps are `TIMESTAMPTZ`. Monthly summaries (Q5) use `Asia/Kuala_Lumpur` month boundaries.
10. S1 is served by each service at its own exact path, `GET /api/status/{service}`, and Ingress routes each one by exact match (G9). A down database returns 200 with `db_reachable: false`.
11. Q6 stops at 10,000 rows and, when it does, ends the file with the line `# truncated at 10000 rows` (G6).
12. N3 marks read every notification for the account created at or before `up_to_id`. An unknown `up_to_id` returns 422.
````

- [ ] **Step 2: Check the prose rule**

```bash
grep -n "—" contract/README.md
```

Expected: no output.

- [ ] **Step 3: Commit**

```bash
git add contract/README.md
git commit -m "phase-a/9: document regeneration and backend rules in contract README

Co-Authored-By: Claude <claude@anthropic.com>"
```

---

### Task 10: OpenAPI 3.1 validation and Checkpoint A (brief step 10)

**Files:**
- Test: `contract/tests/test_openapi_valid.py`
- Modify: `docs/dev-notes/IMPLEMENTATION_NOTES.md`

**Interfaces:**
- Consumes: fixture `openapi_spec`, committed `contract/openapi.json`.

- [ ] **Step 1: Write the test**

`contract/tests/test_openapi_valid.py`:

```python
import json
from pathlib import Path
from typing import Any

from openapi_spec_validator import validate

COMMITTED = Path(__file__).resolve().parent.parent / "openapi.json"


def test_spec_declares_3_1(openapi_spec: dict[str, Any]) -> None:
    assert openapi_spec["openapi"].startswith("3.1.")


def test_committed_spec_validates_as_openapi_3_1() -> None:
    spec = json.loads(COMMITTED.read_text(encoding="utf-8"))
    # validate() picks the 3.1 validator from the "openapi" field and raises on any error.
    validate(spec)
```

- [ ] **Step 2: Run it**

Run: `uv run pytest tests/test_openapi_valid.py -v`
Expected: PASS. This test guards work already done, so it may pass on first run. If `validate` raises, read the error path it prints, fix the model or route that produced the invalid fragment, re-export (Task 8 Step 4) and re-run.

- [ ] **Step 3: Log the test placement decision**

Append to the notes:

```markdown
### CC-019 · Decision · Phase A · 2026-09-26
- **What:** Tests were committed with the brief step they cover (money tests in step 2, route and schema tests in step 7, determinism in step 8). The step 10 commit adds the OpenAPI 3.1 validation test.
- **Why:** Test-first development needs each test in place before its code. Holding all tests to step 10 would mean writing code untested for eight commits.
- **Alternatives:** All tests in one step 10 commit, as the brief's step list implies.
- **Affects:** `contract/tests/`, commit history
- **Needs review:** No
```

- [ ] **Step 4: Run every acceptance check**

From `contract/`:

```bash
uv run pytest -v
uv run python scripts/export_openapi.py
uv run python scripts/export_openapi.py
git status --porcelain openapi.json
uv run python -c "import json; from openapi_spec_validator import validate; validate(json.load(open('openapi.json', encoding='utf-8'))); print('OpenAPI 3.1 valid')"
uv run python -c "import json; s=json.load(open('openapi.json', encoding='utf-8')); [print(m.upper().ljust(5), p, ' '.join(sorted(o['responses']))) for p, ops in sorted(s['paths'].items()) for m, o in sorted(ops.items())]"
```

Expected: pytest all PASS. The `git status` line is empty. `OpenAPI 3.1 valid` is printed. The last command prints 16 lines of method, path and response codes. Keep this output for the report.

- [ ] **Step 5: Write the checkpoint report**

Append to `docs/dev-notes/IMPLEMENTATION_NOTES.md`, using the real command output:

```markdown
## Checkpoint A report · 2026-09-26
1. **Built:** `contract/` uv package `wallet_contract` with string money types, the error envelope, models for all 16 public endpoints grouped by service, the internal N1 model, a stub FastAPI app returning 501, a deterministic export script and the committed `openapi.json`.
2. **Acceptance:**
   - `uv run pytest`: <N> passed. Pass.
   - Export twice, `git status --porcelain openapi.json` empty. Pass.
   - OpenAPI 3.1 validation with `openapi-spec-validator`. Pass.
   - Endpoint list:

     | Method | Path | Responses |
     |---|---|---|
     | (one row per line of the Step 4 listing) | | |
3. **Needs review:** CC-002 (spec change request, Node 25), CC-015 (Q3 received excludes top-ups), CC-017 (T2 documents UPSTREAM_UNAVAILABLE). No deviation candidates in Phase A.
4. **Open questions:** none blocking Phase B, unless the review changes CC-015 or CC-017.
5. **Differs from the brief:** Node 25 instead of 24 LTS (CC-002). Specs moved into `frontend/` and work committed on `main` (CC-003). Two extra error codes (CC-004). Tests committed per step, not all in step 10 (CC-019).
6. **Next phase needs:** approval of this checkpoint and a decision on CC-002. Phase B plan to be written after approval.
```

Replace `<N>` and fill the table from the real output before saving.

Update the **Current state** block:

```markdown
## Current state
- Phase: A complete, waiting for approval
- Last checkpoint: A (2026-09-26)
- Waiting on the user: Checkpoint A approval, decision on CC-002
- Open review items: CC-002, CC-015, CC-017
```

- [ ] **Step 6: Check prose and commit**

```bash
grep -n "—" docs/dev-notes/IMPLEMENTATION_NOTES.md contract/README.md
git add contract/tests/test_openapi_valid.py docs/dev-notes/IMPLEMENTATION_NOTES.md
git commit -m "phase-a/10: add OpenAPI 3.1 validation test and checkpoint A report

Co-Authored-By: Claude <claude@anthropic.com>"
```

Expected: `grep` prints nothing.

- [ ] **Step 7: Stop**

Print the checkpoint report in the chat and wait for approval. Do not start Phase B.
