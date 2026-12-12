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

## Events module

`wallet_contract/events.py` holds what the services and the Load Generator share for measurement: the `EventEnvelope` model (D108), the header names `X-Run-Id` and `X-Request-Id`, run ID helpers (D110) and `to_json_line` (D111). Services print one envelope per line to stdout. Events explain outcomes and are never used to compute a metric.

The module imports only the standard library and pydantic, never FastAPI. It is not part of `openapi.json`. The header parsers never raise: a malformed header becomes `null` on the event, never a failed request. `schema_version` is the version of an event line's shape and is independent of the package version.

## Seed module

`wallet_contract/seed.py` holds the seed account IDs that `db-init` writes and the Load Generator targets (D116, D117): `SEED_ACCOUNT_NAMESPACE`, `SEED_ACCOUNT_COUNT` (1,000), `seed_account_name(n)` (`acct-0001` to `acct-1000`) and `seed_account_id(n)` (a UUIDv5). It imports only the standard library.

## Installing from another repository

Each release is an annotated tag `contract-vX.Y.Z`. Install it with `uv` as a Git dependency from the `contract` subdirectory (D112):

```bash
uv add "wallet-contract @ git+ssh://git@github.com/Ywintersss/fyp-predictive-failover-wallet-app.git@contract-v0.6.0#subdirectory=contract"
```

A tag is never moved once pushed. A fix is a new patch version with a new tag. The FastAPI app's `version` in `app.py` is the HTTP API's own version and does not follow the package version.

## Contract rules

1. Money is a decimal string on the wire. Requests accept up to 2 decimal places (`"250.50"`). Responses always carry 4 (`"250.5000"`), matching `NUMERIC(19,4)`. JSON numbers are rejected.
2. Every error uses one envelope: `{ "error": { "code", "message", "retryable", "request_id" } }`. The codes are listed in `wallet_contract/errors.py`.
3. `retryable: true` means a person may try again later. It never allows an automatic retry.
4. Lists use `{ "items": [...], "next_cursor": "..." | null }`.
5. `/internal/*`, `/healthz` and `/metrics` are not in the public spec.

## Rules for the real services

These are settled. The real services must follow them.

1. A transfer is one database transaction on the primary: deduct, credit and record together. The Account Service call before it is a read-only existence check.
2. A top-up does not call the Account Service. It is one database transaction on the primary, and the account's existence is checked inside it: `UPDATE accounts ... RETURNING` touching zero rows means 404 `ACCOUNT_NOT_FOUND`. T2 therefore never returns `UPSTREAM_UNAVAILABLE`.
3. Rejected attempts write nothing. Every `transactions` row is a committed money movement. There are no `pending` or `failed` statuses. Top-ups are rows too, so T3 finds both.
4. Transfer, top-up and account IDs are client-generated UUIDv4 values. A repeated request with the same ID and the same payload returns 200 and the original result. With a different payload it returns 409 `IDEMPOTENCY_CONFLICT`. Payloads are compared on validated values, with amounts compared as Decimal, so "250.5" equals "250.50". An omitted optional field and an explicit null are the same value.
5. There are no automatic retries anywhere on the write path. Timeouts: UI requests 5s, service to service 2s, database connect 2s, `statement_timeout` 3s.
6. N1 runs after the response. The Transaction Service commits, returns 201, and then calls `POST /internal/notifications` through FastAPI `BackgroundTasks` with a 2s timeout and no retry. A failure is logged and counted in `notifications_dropped_total`. It never changes the transfer result. A notification lost between commit and call is an accepted limitation, stated in the methodology.
7. Query endpoints read from the replica only. T3 reads from the primary.
8. L1 (`/api/loadgen/status`) never touches a database.
9. `/healthz` never touches a database. There is no connection pool pre-ping (D113): a dead connection fails the request that uses it.
10. All timestamps are `TIMESTAMPTZ`. Monthly summaries (Q5) use `Asia/Kuala_Lumpur` month boundaries.
11. S1 is served by each service at its own exact path, `GET /api/status/{service}`, and Ingress routes each one by exact match (G9). A down database returns 200 with `db_reachable: false`.
12. Q6 stops at 10,000 rows and, when it does, ends the file with the line `# truncated at 10000 rows` (G6).
13. N3 marks read every notification for the account created at or before `up_to_id`. An unknown `up_to_id` returns 422.
14. T3 and Q4 return `from_name` and `to_name` by joining the accounts at query time. Names are not stored on the transaction row. `from_name` is null for a top-up.
15. Q3 `direction=in` returns received transfers and top-ups, and `direction=out` returns sent transfers. Q5 `money_in` includes top-ups (G10).
