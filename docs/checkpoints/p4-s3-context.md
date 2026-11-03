# P4-S3 context pass: thin backend (step 3)

Read-only pass, 2026-11-03, for decision D143. Every fact cites a file and line or the command that produced it. "(inferred)" marks anything not read directly. Nothing else in the repository was changed, and this file is not staged.

Every Git Bash command printed an fnm warning first ("We can't find the necessary environment variables to replace the Node version"). It comes from the shell profile and did not affect any output below.

## 1. Snapshot

| Item | Value | Source |
|---|---|---|
| HEAD | `3533a65dab74ff84fddb6356f6b0ecb2d0958485` "p4-s2/8: record the exit check rerun on Python 3.13 and notes entry CC-077" | `git log -1` |
| Branch | `main`, tracking `origin/main`, no ahead/behind shown | `git branch -vv`: `* main 3533a65 [origin/main] ...` |
| `git status --short` | empty (clean) | `git status --short` |
| Other branches | none | `git branch -vv` |
| Remote | `https://github.com/Ywintersss/fyp-predictive-failover-wallet-app.git` | `git config --get remote.origin.url` |
| Tracked files | 218 | `git ls-files \| wc -l` |

Tags (`git for-each-ref refs/tags`):

| Tag | Type | Tag object | Target commit |
|---|---|---|---|
| `checkpoint-a` | annotated | `f79df9c7` | `f25f4f72f95285dc2d7643ad08ebe695c3d2415e` |
| `checkpoint-b` | lightweight | n/a | `9e6f3ab37df38d36ce635eed4267e8cc5a3cfb2a` |
| `checkpoint-c` | lightweight | n/a | `f34e26e68185a6fcf13dbfde7bfde332c3101450` |
| `contract-v0.2.0` | annotated | `1fe42299` | `28a46ebd6a1f958f9d8c83a28dd4663e41e0c154` |
| `p4-s2-contract` | annotated | `41b9008b` | `3533a65d` (HEAD) |

Whether `p4-s2-contract` is on GitHub was not checked (no network). `contract-v0.2.0` was pushed per `docs/checkpoints/p4-s2.md:205-208`.

Ignored, untracked paths in the tree (`git status --short --ignored`): `.playwright-mcp/`, `.superpowers/` (has its own `.superpowers/sdd/.gitignore`), `contract/.pytest_cache/`, `contract/.venv/`, `__pycache__/` dirs, `frontend/dist/`, `frontend/node_modules/`.

## 2. Rules

Instruction files: `CLAUDE.md`, `contract/CLAUDE.md`, `frontend/CLAUDE.md`. No `AGENTS.md`, `.cursorrules` or `.claude/` in the repository (`find`, `ls -a`).

| Rule binding step 3 | Source |
|---|---|
| Money is a decimal string; never Python `float` | `CLAUDE.md` rule 1 |
| No automatic retries in any layer, no retry wrappers or middleware | `CLAUDE.md` rule 2 |
| Timeouts: service to service 2s, DB connect 2s, `statement_timeout` 3s | `CLAUDE.md` rule 3 |
| Exact pins; Python `==`; a new dependency needs a log entry before it is added | `CLAUDE.md` rule 6 |
| Spec files (`DESIGN.md`, `SCREENS.md`, the brief) read-only | `CLAUDE.md` rule 7 |
| Anything touching timeouts, retries, pooling or the write path is a deviation candidate, flagged in the checkpoint report | `CLAUDE.md` rule 8 |
| Docs prose: no em dashes, no filler | `CLAUDE.md` rule 9 |
| One commit per numbered step, message names phase and step | `CLAUDE.md` rule 10. Recent practice: `p4-s2/N: ...` (`git log`) |
| Contract change flow: edit models, `uv run python scripts/export_openapi.py`, `npm run gen:api`, commit both generated files | `CLAUDE.md` "Layout" paragraph |
| `services/` does not exist yet | `CLAUDE.md` "Layout" |
| Python uses `python`, tooling through `uv`; Node 24 through fnm | `CLAUDE.md` "Environment" |
| Contract commands: `uv sync`, `uv run pytest`, export script | `contract/CLAUDE.md:7-11` |
| A new error code must also be added to `ERROR_CODES` in `frontend/src/lib/api.ts` | `contract/CLAUDE.md:16` |
| JSON numbers rejected for money | `contract/CLAUDE.md:17` |
| Frontend: writes use client IDs, carried across resends; success only if returned `id` matches | `frontend/CLAUDE.md:36-37` |
| Notes: one file per phase, numbering continues, never reused or edited; entry types and format | `docs/dev-notes/IMPLEMENTATION_NOTES.md:11`, `docs/CC_KICKOFF.md` 9.2, 9.3 |
| Phase notes file named per step (`p4-s2.md`), index row added | CC-071, `docs/dev-notes/p4-s2.md:4` |
| Kickoff out of scope: real services, database code, PgBouncer stack | `docs/CC_KICKOFF.md` Section 10, item 1 and 2 |

Last CC number: **CC-077** (`docs/dev-notes/p4-s2.md:49`). Next is CC-078.

`IMPLEMENTATION_NOTES.md:4-7` still says "Waiting on the user: approval of P4-S2 Phase B, then the `p4-s2-contract` tag", but that tag exists on HEAD. The current-state block is stale.

## 3. The API a transfer needs

### 3a. Every route

All from `contract/wallet_contract/app.py`. Every route also documents 500 `INTERNAL_ERROR` (`contract/wallet_contract/responses.py:20`). Base path is `/api` for all public routes.

| ID | Method, path | Tag | Request | Response | Statuses (codes) | Line |
|---|---|---|---|---|---|---|
| A1 | POST `/api/accounts` | accounts | `AccountCreate` | `Account` | 201, 200 repeat, 409 IDEMPOTENCY_CONFLICT, 422 VALIDATION_ERROR, 503 DB_UNAVAILABLE | 73-84 |
| A2 | GET `/api/accounts/{account_id}` | accounts | path UUID | `Account` | 200, 404 ACCOUNT_NOT_FOUND, 422, 503 DB_UNAVAILABLE | 87-96 |
| T1 | POST `/api/transfers` | transactions | `TransferCreate` | `Transfer` | 201, 200 repeat, 404, 409, 422 (4 codes), 503 (2 codes) | 103-124 |
| T2 | POST `/api/topups` | transactions | `TopUpCreate` | `TopUp` | 201, 200 repeat, 404, 409, 422, 503 DB_UNAVAILABLE | 127-149 |
| T3 | GET `/api/transactions/{transaction_id}` | transactions | path UUID | `Transaction` | 200, 404 TRANSACTION_NOT_FOUND, 422, 503 | 152-164 |
| Q1 | GET `/api/query/accounts` | query | `limit` 1-50 (50), `cursor` | `AccountSummaryPage` | 200, 422, 503 | 173-182 |
| Q2 | GET `/api/query/accounts/{account_id}` | query | path UUID | `Account` | 200, 404, 422, 503 | 185-192 |
| Q3 | GET `/api/query/accounts/{account_id}/transactions` | query | `direction`, `limit` 1-100 (20), `cursor` | `HistoryPage` | 200, 404, 422, 503 | 195-210 |
| Q4 | GET `/api/query/transactions/{transaction_id}` | query | path UUID | `Transaction` | 200, 404 TRANSACTION_NOT_FOUND, 422, 503 | 213-220 |
| Q5 | GET `/api/query/accounts/{account_id}/summary` | query | `month` pattern | `MonthSummary` | 200, 404, 422, 503 | 223-232 |
| Q6 | GET `/api/query/accounts/{account_id}/export.csv` | query | `from`, `to` dates | text/csv | 200, 404, 422, 503 | 235-249 |
| Q7 | GET `/api/query/accounts/{account_id}/recipients` | query | `limit` 1-10 (5) | `RecipientList` | 200, 404, 422, 503 | 252-261 |
| N2 | GET `/api/notifications` | notifications | `account_id`, `limit`, `cursor` | `NotificationPage` | 200, 422, 503 | 268-277 |
| N3 | POST `/api/notifications/read` | notifications | `MarkReadRequest` | `MarkReadResult` | 200, 422, 503 | 280-287 |
| L1 | GET `/api/loadgen/status` | status | none | `LoadgenStatus` | 200, 500 only | 294-301 |
| S1 | GET `/api/status/{service}` | status | path `ServiceName` | `ServiceStatus` | 200, 422 | 304-314 |

Not in the spec: N1 `POST /internal/notifications` (`models/internal.py:12`), `/healthz`, `/metrics` (`app.py:3-4`, `contract/README.md:39`). `tests/test_app.py:14-31,54-57` pins exactly these 16 operations and the exclusions.

### 3b. Routes step 3 must serve

**T1 POST `/api/transfers`** (`app.py:103-124`, `models/transactions.py:25-47`)

| Field | Type, constraints | Source |
|---|---|---|
| `id` (request) | UUIDv4 (validated as v4, published as `format: uuid`), required | `idempotency.py:24`, `transactions.py:30` |
| `from_account_id`, `to_account_id` | UUID, any version | `transactions.py:31-32` |
| `amount` | `PositiveMoneyIn`: string `^(0\|[1-9][0-9]{0,14})(\.[0-9]{1,2})?$`, above zero, JSON numbers rejected | `money.py:15,25-32,77` |
| `reference` | string max 140, or null, optional | `transactions.py:34` |
| extra fields | forbidden | `transactions.py:28` |
| Response `id`, `from_account_id`, `to_account_id` | UUID | `transactions.py:40-42` |
| `amount`, `from_balance_after` | `MoneyOut`: string, exactly 4 places | `money.py:16,69-74` |
| `reference` | string or null | `transactions.py:44` |
| `updated_at` | aware datetime, the sender's `updated_at` after commit | `transactions.py:46` |
| `created_at` | aware datetime | `transactions.py:47` |

T1 error codes: 404 ACCOUNT_NOT_FOUND; 409 IDEMPOTENCY_CONFLICT; 422 VALIDATION_ERROR, SAME_ACCOUNT, CURRENCY_MISMATCH, INSUFFICIENT_FUNDS; 503 DB_UNAVAILABLE, UPSTREAM_UNAVAILABLE (`app.py:113-119`). UPSTREAM_UNAVAILABLE is the failed Account Service existence check (`contract/README.md:45`; mock `frontend/src/mocks/handlers.ts:67`). Only T1 documents it (`tests/test_app.py` `test_only_transfers_document_upstream_unavailable_cc_026`). When each 422 applies is not written in the contract beyond the code names. The mock checks in this order: idempotency, SAME_ACCOUNT, ACCOUNT_NOT_FOUND, INSUFFICIENT_FUNDS (`frontend/src/mocks/db.ts:152,169,173,174`). CURRENCY_MISMATCH is never produced by the mock, and all accounts are `MYR` only (`models/accounts.py:21,29`).

**T2 POST `/api/topups`** (`app.py:127-149`, `transactions.py:50-68`): `id` UUIDv4, `account_id` UUID, `amount` positive, max `10000.00` (`transactions.py:13-22`). Response `id`, `account_id`, `amount`, `balance_after`, `updated_at`, `created_at`. No Account Service call; zero rows from `UPDATE ... RETURNING` means 404 (`contract/README.md:46`).

**T3 GET `/api/transactions/{transaction_id}`** (`app.py:152-164`): returns `Transaction` (`transactions.py:76-90`): `id`, `kind` (`transfer`\|`topup`), `from_account_id` (null for top-up), `from_name` (joined, null for top-up), `to_account_id`, `to_name` (joined), `amount` MoneyOut, `reference`, `created_at`. Reads the primary (`contract/README.md:51`). 404 means never committed.

**A1 POST `/api/accounts`** (`app.py:73-84`, `models/accounts.py:14-21`): `id` UUIDv4 optional (G4), `owner_name` stripped, 1-80 chars, `currency` `"MYR"` default. Extra forbidden.

**A2 GET `/api/accounts/{account_id}`** (`app.py:87-96`): `Account` (`accounts.py:24-32`): `id` UUID, `owner_name`, `currency` `"MYR"`, `balance` MoneyOut, `created_at`, `updated_at` ("Last balance change. Read-your-writes compares this value.").

**S1 GET `/api/status/{service}`** (`app.py:304-314`, `models/status.py`): path enum `ServiceName`. Response `service`, `db_reachable` bool, `db_role` (`primary`\|`replica`\|`unknown`), `latency_ms` int >= 0 or null, `checked_at`. A down database is 200 with `db_reachable: false`. Each service serves its own exact path (G9, `contract/README.md:55`). Only error documented is 422.

Headers: no route declares any request header parameter in the spec (inferred from `app.py`: no `Header(...)` used). `X-Run-Id` and `X-Request-Id` are defined only in `events.py:33,36`. The frontend sends neither (no match for `X-Request` or `X-Run` in `frontend/src`).

Error envelope: `{ "error": { code, message, retryable, request_id } }` (`errors.py:40-48`). `retryable` true only for DB_UNAVAILABLE and UPSTREAM_UNAVAILABLE (`errors.py:26-37`). `make_error(code, message, request_id: str | None)` generates `str(uuid.uuid4())` when none is given (`errors.py:51-61`).

### 3c. Money and IDs

| Item | Representation | Source |
|---|---|---|
| Request money | string, up to 2 places, `Decimal` in Python | `money.py:15,62-66` |
| Response money | string, exactly 4 places (`NUMERIC(19,4)`), serialised by `quantize` and `format "f"` | `money.py:16,51-53,69-74` |
| Limit | below 10^15, 15 integer digits | `money.py:22,42` |
| `MoneyOut` input | accepts `Decimal` or string up to 4 places; rejects float and int | `money.py:35-48` |
| Frontend | integer sen as `BigInt` | `CLAUDE.md` rule 1, `frontend/src/mocks/fixtures.ts:13` |
| Client IDs (A1, T1, T2) | UUIDv4 required | `idempotency.py:24` |
| Account and transaction IDs in paths and response bodies | plain `UUID`, any version | `app.py:95,163`, `accounts.py:27`, `transactions.py:31-32` |
| Request ID | canonical hyphenated UUID | `errors.py:58`, `events.py:36,50-54` |

### 3d. Idempotency and insufficient funds

- Idempotency is written down: `idempotency.py:7-20` (same id and payload: 200 and original result, no write; different payload: 409; amounts compared as Decimal). `contract/README.md:48` adds "An omitted optional field and an explicit null are the same value." Tests: `contract/tests/test_idempotency.py`, `test_app.py` `test_idempotent_writes_document_200_201_409`.
- The request field is `id`, not `transaction_id` (`transactions.py:30`). `transaction_id` appears only as the T3/Q4 path parameter (`app.py:153,214`) and in `NotificationCreate` (`internal.py:18`).
- Insufficient funds: only the code `INSUFFICIENT_FUNDS` in T1's 422 (`app.py:117`) and "Rejected attempts write nothing" (`app.py:109`, `contract/README.md:47`). No rule on balance floor (inferred: balance must stay >= 0, since `MoneyOut` rejects signed values, `money.py:42`).

### 3e. Is `app.py` reusable?

- Spec-only. Every handler returns `not_implemented()` (501) (`app.py:1,57-60`). Routers are module-level `APIRouter` objects (`accounts`, `transactions`, `query`, `notifications`, `system`, `app.py:70,100,168,265,291`) with stub handlers bound, so mounting them would serve 501s. A service cannot import them for real handlers without re-declaring routes (inferred).
- Reusable pieces: `validation_error_handler` (`app.py:47-54`) but it does not pass a `request_id`, so it would not echo `X-Request-Id` (D150); `error_responses` (`responses.py`); all models; `events.py`.
- Tests against `openapi.json`: `tests/test_export.py:39-41` checks the committed file matches the stub app; `tests/test_openapi_valid.py` validates the spec. No test checks a real implementation against `openapi.json`.

### 3f. `ServiceName` and base path

`ServiceName` = `account`, `transaction`, `query`, `notification` (`models/status.py:8-12`). No `db-init` member (correct: not a service). Base path `/api` (`app.py:70,100,168,265,291`). The frontend uses one origin: Vite proxies `/api` to `http://localhost:8000` (`frontend/vite.proxy.ts:3,10`).

## 4. Contract package

| Item | Value | Source |
|---|---|---|
| Name, version | `wallet-contract` 0.2.0 | `contract/pyproject.toml:2-3` |
| `requires-python` | `==3.13.*` | `contract/pyproject.toml:6` |
| `.python-version` | `3.13` | `contract/.python-version:1` |
| Runtime deps | `fastapi==0.141.1`, `pydantic==2.13.5` | `contract/pyproject.toml:7-10` |
| Build | `hatchling==1.32.4` | `contract/pyproject.toml:13` |
| Dev deps | `httpx2==2.13.1`, `openapi-spec-validator==0.9.0`, `pytest==9.1.1` | `contract/pyproject.toml:22-27` |
| Starlette (transitive) | 1.7.0 | `contract/.venv/Lib/site-packages/starlette-1.7.0.dist-info` |

`uvicorn`, `asyncpg`, `prometheus-client`, `uvloop`: none in any tracked file except `docs/CC_KICKOFF.md` (`grep -rniE` over the tree, `.venv` and `node_modules` aside). None in `contract/uv.lock`. The kickoff pins `uvicorn` 0.54.0 "only if you run the stub locally" (`docs/CC_KICKOFF.md:130`).

Tests: run from `contract/` with `uv run pytest` (`contract/CLAUDE.md:9`). 179 tests, all passing at the last recorded run (`docs/checkpoints/p4-s2.md:9`). Not re-run here: `uv run` is forbidden by this pass, and collection would write `.pytest_cache`. A static count finds 99 test functions in 9 files and 22 `parametrize` decorators (`grep`).

```
$ git describe --tags --match 'contract-v*' --abbrev=0
contract-v0.2.0
$ git diff --stat contract-v0.2.0 -- contract/
(no output: contract/ is identical to the tag)
```

Commits after the tag touch only docs: `52d32fb`, `3533a65` (`git log contract-v0.2.0..HEAD`).

## 5. Backend traces already present

| Kind | Found | Evidence |
|---|---|---|
| SQL, schema, migrations, seed SQL | none | `find` for `*.sql` |
| Python service code, `services/` | none | `find`; `CLAUDE.md` "Layout" |
| `Dockerfile`, `.dockerignore`, compose | none | `find` |
| `.github/` | none | `find` |
| Any `*.yml` | only `.playwright-mcp/*.yml` (ignored browser snapshots) | `find` |
| Mock seed accounts | 5 accounts | `frontend/src/mocks/fixtures.ts:5-30` |

Mock accounts, reusable as the readable demo names (D117):

| Mock ID (random UUIDv4) | Owner name | Mock balance |
|---|---|---|
| `4b1f0c52-6a3e-4d8b-9c21-7e5a1d9f3b60` | Aisyah Rahman | 1250.00 |
| `9e2d7a14-3c85-4f06-b1a7-52c8e0f4d913` | Daniel Tan | 830.50 |
| `c3a85e70-1b24-4d9f-8e63-0a7b5c2d1f48` | Mei Ling Wong | 2100.00 |
| `71f4b2c9-8d06-4e3a-a5b1-6c9e2f0d8a37` | Ravi Kumar | 45.25 |
| `e6c0d3a8-5f17-4b92-8d4e-3a1b9c7f2e05` | Nur Hana | 0.00 |

The mock also seeds 24 transactions for Aisyah (`fixtures.ts:35-50`) and notifications (`db.ts:88-90`). Notification message format: `` `${from.ownerName} sent you ${formatMoney(...)}` `` (`db.ts:186`).

## 6. Frontend facts the backend must match

Endpoints called (`frontend/src/app/queries.ts`, pages):

| Route | Caller |
|---|---|
| A1 | `pages/OpenAccountPage.tsx:71-72,100` |
| A2 | `app/queries.ts:27` |
| T1 | `pages/SendPage.tsx:58-59` |
| T2 | `pages/TopUpPage.tsx:51-52` |
| T3 | `app/queries.ts:90`, `lib/api.ts:219-220` |
| Q1 `?limit=50` | `app/queries.ts:31`, used by `app/AccountSwitcher.tsx:67` |
| Q2, Q3, Q4, Q5, Q7 | `app/queries.ts:46,54,81,61,67` |
| Q6 | `pages/ActivityPage.tsx:128` |
| N2, N3 | `app/queries.ts:35,95`, `pages/NotificationsPage.tsx:48` |
| L1 | `app/queries.ts:42` |
| S1, all four services | `app/queries.ts:102`, `pages/StatusPage.tsx:17,76` |

- Client: `openapi-fetch` with a 5s `AbortSignal.timeout` (`lib/api.ts:6,29-33,42-44`). Errors are classified by `ERROR_CODES` (`lib/api.ts:12-27,80`) and the envelope's `request_id` is shown in debug details (`lib/api.ts:168`, `lib/reads.ts:56`).
- Client IDs: `crypto.randomUUID()` (v4) (`outcome/useMoneyRequest.ts:123`, `pages/OpenAccountPage.tsx:68`). UUID check accepts any version (`lib/ids.ts:4`).
- Mock layer: MSW (`src/mocks/`), in-memory primary and replica (`db.ts`), scenarios `normal`, `slow`, `timeout`, `db-unavailable`, `upstream-unavailable`, `network-error`, `replica-lag`, `run-active` (`mocks/scenarios.ts:4`). Mock error `request_id` is `mock-N`, not a UUID (`mocks/handlers.ts:25`). Q1 in the mock returns accounts in insertion order (`db.ts:272-275`).
- `du -sh frontend/node_modules`: **221M**. Also `contract/.venv` 32M, `.playwright-mcp` 4.5M, `.superpowers` 2.2M. No `.dockerignore` exists.

## 7. Tooling on this machine (Git Bash)

### 7a. uv and Python

```
$ uv --version
uv 0.12.19 (bea138450 2026-09-24 x86_64-pc-windows-msvc)
$ uv python list --only-installed
warning: Failed to inspect Python interpreter ... C:\ProgramData\chocolatey\bin\python3.14.exe
  ... Cannot find file at 'c:\python314\python.exe'
cpython-3.13.9-windows-x86_64-none    C:\Users\shawn\AppData\Local\Programs\Python\Python313\python.exe
$ uv python find 3.13
C:\Users\shawn\AppData\Local\Programs\Python\Python313\python.exe
```

| Command | Resolves to | Version |
|---|---|---|
| `python` | `/c/Users/shawn/AppData/Local/Programs/Python/Python313/python` | 3.13.9 |
| `python3` | `/c/Users/shawn/AppData/Local/Microsoft/WindowsApps/python3` (Store alias) | none: "Python was not found" |
| `contract/.venv` | home `...\Python313`, `version_info = 3.13.9`, uv 0.12.19 | `contract/.venv/pyvenv.cfg` |

A broken Chocolatey `python3.14.exe` shim is on `PATH`.

### 7b. Event loop

```
3.13.9 (tags/v3.13.9:8183fa5, Oct 14 2025, 14:09:13) [MSC v.1944 64 bit (AMD64)]
ProactorEventLoop
```

### 7c. Docker

- `docker version`: client 29.1.3, API 1.52, context `desktop-linux`. Server **not reachable**: "failed to connect to the docker API at npipe:////./pipe/dockerDesktopLinuxEngine ... The system cannot find the file specified." Docker Desktop is not running.
- `docker info`: same connection error, so storage driver and containerd image store are unknown. Needed: start Docker Desktop and rerun `docker info`.
- `docker buildx version`: `github.com/docker/buildx v0.30.1-desktop.1`.
- `docker buildx ls`: builders `default` and `desktop-linux*`, both `error`, no platforms listed, for the same reason.

### 7d. psql

`command -v psql` finds nothing ("psql: command not found"). Not installed on `PATH`.

### 7e. Git and line endings

| Item | Value |
|---|---|
| `git --version` | 2.52.0.windows.1 |
| `core.autocrlf` | `true` |
| `.gitattributes` | `* text=auto eol=lf`, `*.png binary`, `*.ico binary`, `*.woff2 binary` (`.gitattributes:1-4`) |
| Index EOLs | 215 `i/lf`, 3 `i/none` (empty files: `contract/tests/__init__.py`, `contract/wallet_contract/models/__init__.py`, `contract/wallet_contract/py.typed`) |
| Working tree EOLs | 215 `w/lf`, 3 `w/none` |

No tracked file has a non-LF line ending. `eol=lf` overrides `autocrlf` for checkouts, so new `.sql` and `.sh` files will check out LF (inferred from Git attribute precedence).

## 8. Conflicts

1. **D23 names the transfer ID `transaction_id`; the contract calls it `id`.** `TransferCreate.id` (`contract/wallet_contract/models/transactions.py:30`), `Transfer.id` (`:40`), and the frontend checks that the returned `id` matches (`frontend/CLAUDE.md:37`). Renaming the wire field would be a contract change and a new tag. The brief should say the wire field is `id` and, if wanted, the column is `transaction_id`. **Changes the brief.**
2. **The kickoff puts real services and database code out of scope.** `docs/CC_KICKOFF.md` Section 10, items 1 and 2; `CLAUDE.md` "Layout" says `services/` does not exist yet. The step 3 brief must state that it supersedes this, and the root `CLAUDE.md` layout line needs an update. **Changes the brief.**
3. **Pre-ping: the contract says it is allowed, D113 forbids it.** `contract/README.md:53` and `docs/CC_KICKOFF.md:171`: "Connection pool pre-ping is allowed and is stated in the methodology." D113 is stricter, so nothing breaks, but the README rule reads as permission. Updating it is a contract-package docs change (new patch tag if `contract/` changes, see item 9). **Changes the brief.**
4. **T1 needs an Account Service call that no route or model defines.** `contract/README.md:45`: "The Account Service call before it is a read-only existence check." T1 documents 503 `UPSTREAM_UNAVAILABLE` for it (`app.py:118`), and the frontend has an `upstream-unavailable` scenario (`mocks/scenarios.ts:14`). D3 has the Transaction Service update both balances, which matches, but the brief must say which Account Service endpoint is called (A2 is "Read an account from the primary", `app.py:90`), with the 2s timeout and no retry. **Changes the brief.**
5. **`ErrorEnvelope.request_id` echo (D150) is not built into the contract's handlers.** `validation_error_handler` calls `make_error` without a request ID (`app.py:53`), so it always generates a fresh one. `make_error` takes `str`, while `request_id_from_header` returns `uuid.UUID | None` (`errors.py:51`, `events.py:132`). Services need their own exception handlers that pass `str(request_id)`. The frontend sends no `X-Request-Id`, so UI requests always get a server-generated ID. **Changes the brief.**
6. **No Docker daemon on this machine.** `docker version` cannot reach the server; `docker buildx ls` shows both builders in `error` with no platforms (Section 7c). Local `linux/arm64` builds also need QEMU or binfmt support, which could not be checked. **Blocks the build** locally until Docker Desktop runs; CI is unaffected.
7. **No `psql` on this machine.** `command -v psql` is empty. `db-init` uses `asyncpg`, so this only matters for manual checks. **Note only.**
8. **Docker build context.** An editable path dependency on `../contract` means the build context must be the repository root (inferred), which holds `frontend/node_modules` (221M), `contract/.venv` (32M) and `.playwright-mcp`. No `.dockerignore` exists. Also, an editable install inside the image needs the contract source at the same relative path; `uv sync --no-editable` or equivalent avoids that (inferred). **Changes the brief.**
9. **The CI contract guard and repository history.** `contract/` matches `contract-v0.2.0` today (Section 4), so the guard passes. In GitHub Actions, `actions/checkout` fetches one commit and no tags by default, so `git describe --match 'contract-v*'` would fail unless the job fetches tags or full history (inferred from checkout defaults). Any step 3 edit under `contract/` (item 3, or new shared helpers) makes the guard fail until a new `contract-v0.2.x` tag exists. **Changes the brief.**
10. **New dependencies need log entries first.** `asyncpg`, `uvicorn`, and any metrics library are absent from every lockfile (Section 4). `CLAUDE.md` rule 6 requires a Dependency added entry before adding each. The only existing pin is `uvicorn` 0.54.0 in the kickoff (`docs/CC_KICKOFF.md:130`), for the stub, not for services. **Changes the brief.**
11. **Seed IDs and demo names.** D117 wants UUIDv5 seed IDs; the frontend mock uses random v4 IDs (`fixtures.ts:5-11`). Nothing in the frontend checks the version (`lib/ids.ts:4`), and contract path and body account IDs accept any version, so v5 seeds work. Only client-generated IDs (A1, T1, T2) must be v4 (`idempotency.py:24`). Mock balances differ from D116's 10,000.00. The five mock names are available for the first accounts. **Note only.**
12. **Q1 order decides which accounts the picker shows.** The frontend asks for `limit=50` (`queries.ts:31`) and shows the first page in `AccountSwitcher` (`AccountSwitcher.tsx:67`). With 1,000 seeded accounts, the readable names only appear if Q1's order puts them first. Q1 belongs to the Query Service, which step 3 does not build, so the UI cannot pick an account against the real backend after step 3 alone (inferred). **Changes the brief** (state Q1 order now or in step 4).
13. **N1 and `notifications_dropped_total`.** The Transaction Service must call `POST /internal/notifications` after 201 with a 2s timeout and count failures in `notifications_dropped_total` (`contract/README.md:50`, `models/internal.py:1-4`). Step 3 builds no Notification Service and no metrics library is pinned. The brief must say whether N1 is built, stubbed or skipped, and how the counter is exposed. **Changes the brief.**
14. **`/healthz`, `/metrics` and S1 are service-owned and unspecified in the contract.** They are excluded from `openapi.json` (`app.py:3-4`). S1 needs `db_role`, which implies a recovery check on the database (inferred: `pg_is_in_recovery()`). Each service serves only its own S1 path (G9). **Note only.**
15. **Local runs differ from the image's event loop.** `--loop asyncio` on Windows gives `ProactorEventLoop` (Section 7b); the Linux image gets the default selector loop (inferred). Measurement runs only in the image, but local test timings are not comparable. **Note only.**
16. **Implementation notes current state is stale.** `IMPLEMENTATION_NOTES.md:4-7` waits on a tag that already exists (Section 1). The step 3 notes file and index row should fix it. **Note only.**
17. **README install URL is SSH; `origin` is HTTPS.** `contract/README.md:28` uses `git+ssh://git@github.com/...`; `remote.origin.url` is `https://...`. Only relevant if the services project or CI installs the contract from Git instead of the path dependency. **Note only.**

## 9. Other things the brief writer should know

- Notes for step 3 would go in a new `docs/dev-notes/p4-s3.md`, starting at CC-078, with a new index row (CC-071 pattern). The step 2 brief lives at `docs/briefs/CC_Brief_P4_S2_Contract.md`; its context pass at `docs/checkpoints/p4-s2-context.md`.
- `events.py` already exports reusable aliases for step 3 (`EventId`, `UtcDatetime`, `EventType`, `ServiceLabel`, `RunId`, CC-072) and `SERVICE_PATTERN` accepts `db-init` (`events.py:46-47`). It imports no FastAPI (`events.py:8-9`).
- The contract's balance and money columns are assumed `NUMERIC(19,4)` (`money.py:22`, `contract/README.md:35`). Timestamps are `TIMESTAMPTZ` (`contract/README.md:54`).
- Transfer response gives only the sender's balance and `updated_at` (`transactions.py:45-46`). Read-your-writes compares `updated_at` (`accounts.py:32`).
- Every `transactions` row is a committed money movement, no `pending` or `failed` status, top-ups included (`contract/README.md:47`). Names are joined at query time, never stored on the row (`transactions.py:77-80`).
- `httpx2==2.13.1` is the contract's test client dependency (`contract/pyproject.toml:24`), not `httpx`. A services test suite that uses FastAPI's `TestClient` will need the same or an equivalent, pinned and logged.
- The Python 3.13 on this machine is 3.13.9, not the 3.13.14 used in the WSL exit check (CC-077, `docs/dev-notes/p4-s2.md:50`). A `python:3.13` base image will have its own patch version; pinning the image tag exactly fixes it (inferred).
- The frontend's MSW mock is the only executable description of T1's check order and side effects (Section 3b). It is not normative.
- One frontend origin: in dev, all `/api` traffic goes to `localhost:8000` (`vite.proxy.ts:3`). Running Account and Transaction Services on separate ports locally needs a router in front, or the UI can only reach one of them (inferred).

## 10. Questions for Claude

1. D23: is `transaction_id` the database column name only, with the wire field staying `id`? If not, a contract change and `contract-v0.3.0` come first.
2. Which Account Service endpoint does T1's existence check call: A2 as published, or a new internal route outside `openapi.json`? Does the check happen before the transaction starts, given D3 locks both rows anyway?
3. Should `contract/README.md` rule 9 (pre-ping allowed) be corrected to match D113, accepting a `contract-v0.2.1` tag so the CI guard passes?
4. Is N1 in step 3? If so, what receives it before the Notification Service exists, and which metrics library exposes `notifications_dropped_total`?
5. Does step 3 include the Query Service's Q1 (and Q2), so the UI can pick an account against the real backend? If not, how is the demo checked?
6. Docker build context: repository root with a new `.dockerignore`, and the contract installed non-editable in the image?
7. Should the CI guard fetch tags (`fetch-depth: 0` or `git fetch --tags`) and compare `contract/` against the latest `contract-v*` tag reachable from HEAD, or the latest by version?
8. The check order for T1's 422 and 404 codes (idempotency, SAME_ACCOUNT, ACCOUNT_NOT_FOUND, INSUFFICIENT_FUNDS in the mock): is that order normative? When, if ever, is `CURRENCY_MISMATCH` returned while every account is MYR?
9. Should the user start Docker Desktop so a follow-up pass can record the storage driver, the containerd image store setting and the builders' platforms?
