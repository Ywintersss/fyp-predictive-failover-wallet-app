# Wallet kickoff design

Date: 2026-09-26. Status: draft for review.

This document does not restate the brief. `docs/CC_KICKOFF.md`, `frontend/DESIGN.md` and `frontend/SCREENS.md` remain the specification. This file records how the work will be organised and the resolutions agreed in chat (CC-001 to CC-010 in the implementation notes).

## 1. Intent

- **Outcome:** a typed contract, a frontend foundation and nine screens on mocks, delivered in three gated phases.
- **Success:** each checkpoint's acceptance checks pass with real command output, and the UI never reports "no money moved" unless that is known for certain.
- **Priority:** honest behaviour under failure over visual polish.

## 2. Resolutions agreed in chat

| Item | Resolution | Entry |
|---|---|---|
| Node | Node 25.2.1 for all phases, `.nvmrc` says `25`. Awaiting formal approval | CC-002 |
| Spec location and git | Specs in `frontend/`. Commit each step on `main` | CC-003 |
| Error codes | Add `TRANSACTION_NOT_FOUND` and `INTERNAL_ERROR` | CC-004 |
| Zero amounts | `MoneyIn` as specified. Greater-than-zero check on T1 and T2 amounts | CC-005 |
| 422 shape | Envelope replaces FastAPI's `HTTPValidationError` | CC-006 |
| Lists | `{ items, next_cursor }`. N2 adds `unread_count` | CC-007 |
| T3 scope | Resolves transfers and top-ups | CC-008 |
| Top-up copy | "Top-up failed. No money moved." | CC-009 |
| Spec validation | `openapi-spec-validator`, pinned dev dependency | CC-010 |

## 3. Phase A design

### 3.1 Package layout

```
contract/
├── pyproject.toml            uv project, Python 3.13, exact pins
├── wallet_contract/
│   ├── money.py              MoneyIn, MoneyOut
│   ├── errors.py             ErrorCode enum, ErrorBody, ErrorEnvelope
│   ├── pagination.py         Page[T] generic: items, next_cursor
│   ├── responses.py          helper that builds a route's error responses dict
│   ├── models/
│   │   ├── accounts.py       A1, A2
│   │   ├── transactions.py   T1, T2, T3
│   │   ├── query.py          Q1 to Q7
│   │   ├── notifications.py  N2, N3
│   │   ├── internal.py       N1 (excluded from public OpenAPI)
│   │   ├── loadgen.py        L1
│   │   └── status.py         S1 (G7, G9)
│   └── app.py                stub FastAPI app, one router per service
├── scripts/export_openapi.py
└── tests/
```

One file per service keeps each model group small and mirrors how the real services will split later.

### 3.2 Money types

- `MoneyIn`: `Annotated[Decimal, BeforeValidator(...), WithJsonSchema(...)]`. The validator accepts only `str` (so JSON numbers are rejected), checks the brief's regex, then returns `Decimal`. The schema is `{"type": "string", "pattern": <regex>}`.
- `MoneyOut`: `Annotated[Decimal, PlainSerializer(...), WithJsonSchema(...)]`. It serialises with `quantize(Decimal("0.0001"))` and `format(..., "f")`, so there is never an exponent. The schema is `{"type": "string", "pattern": "^\d{1,15}\.\d{4}$"}`.
- `WithJsonSchema` pins the same `type: string` in both validation and serialisation modes. Without it, Pydantic can emit `anyOf: [number, string]` for `Decimal` input.
- Amount fields on T1 and T2 add a greater-than-zero check (CC-005). The T2 cap of RM 10,000 is enforced in the model too.

### 3.3 Stub app and OpenAPI

- Each public `/api` route returns 501 with the envelope. Each route declares its success response and every error it can return, using the `responses.py` helper, so the envelope is referenced once through `$ref`.
- A `RequestValidationError` handler returns the envelope with `VALIDATION_ERROR`. A custom `openapi()` removes `HTTPValidationError` and `ValidationError` from the components and replaces every 422 with the envelope (CC-006).
- N1 is defined in `models/internal.py` and is never mounted on the public app.
- Idempotency text (brief step 6) goes in the descriptions of T1, T2 and A1.
- S1 is `GET /api/status/{service}` with `service` as an enum (G9).

### 3.4 Export

`export_openapi.py` calls `app.openapi()` and writes `json.dumps(spec, sort_keys=True, indent=2, ensure_ascii=False)` plus a trailing newline, with LF line endings forced on Windows. The tests run the export twice and compare bytes.

### 3.5 Tests

These are the five tests from brief step 10, plus:

- The 3.1 validation through `openapi-spec-validator`.
- A check that no `/internal`, `/healthz` or `/metrics` path appears in the spec.
- A check that no `HTTPValidationError` remains.

The money tests are written first (TDD).

## 4. Phases B and C

Phases B and C follow brief Sections 7 and 8 as written. The frontend-design and ui-ux-pro-max skills are used during implementation, inside the Violet Ledger tokens and rules. DESIGN.md wins over any suggestion from those skills. Each of those phases gets its own plan, written after the previous checkpoint is approved, because checkpoint review may change the inputs.

## 5. Out of scope

Brief Section 10 applies unchanged.
