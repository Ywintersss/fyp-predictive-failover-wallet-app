# P4-S6 context pass: application repository

Read-only context pass (D143) for the services phase step 6 brief. Everything below was read from disk on 2026-11-09. Paths are relative to the repository root. Where something was not found, the report says so.

How the pass ran: the agent ran in WSL (Linux) and drove the repository at `D:\Projects\FYP\fyp-predictive-failover-wallet-app` through Git Bash (`C:\Program Files\Git\bin\bash.exe`) for every `git` and `uv` command, so the Windows `.venv` folders were used as they are. The Linux `uv` was never run against this repository, because it would have rebuilt the Windows venvs. Files were read through `/mnt/d/...`. `git status --porcelain` was empty before and after the pass, apart from this file.

---

## 3.0 Environment

### 3.0.1 Versions

| Item | Value |
|---|---|
| Date and time | 2026-11-09 20:24:50 MPST (UTC+8) |
| Windows | Microsoft Windows [Version 10.0.26200.9711] |
| Git Bash | GNU bash, version 5.2.37(1)-release (x86_64-pc-msys) |
| git | 2.52.0.windows.1 |
| uv | 0.12.19 (bea138450 2026-09-24 x86_64-pc-windows-msvc) |
| node | v25.2.1 (Git Bash login shell PATH; see note) |
| npm | 11.6.2 (same shell) |
| `uv run --frozen python -V` in `services/` | Python 3.13.9 |
| `uv run --frozen python -V` in `contract/` | Python 3.13.9 |

Note: `.nvmrc` says `24` and `frontend/package.json` has `"engines": {"node": ">=24.15.0 <25"}` with `engine-strict=true` in `frontend/.npmrc`. The Node on the Git Bash PATH is 25.2.1, outside that range. `CLAUDE.md` says Node runs through fnm, which this non-interactive shell did not activate. No npm command was run.

### 3.0.2 Branch and HEAD

- Branch: `main`, tracking `origin/main`, not ahead or behind (`## main...origin/main`).
- HEAD: `f27ae5f36e4f7a06926409da21c125171a788146` `p4-s3/21: exit check passed, rulings CC-099 to CC-104`.
- `git status --porcelain`: empty. No stashes.

### 3.0.3 Tags

All tags are annotated. "Peels to" is the commit.

| Tag | Tag object | Peels to | Local | Remote |
|---|---|---|---|---|
| `contract-v0.2.0` | `1fe42299` | `28a46ebd6a1f958f9d8c83a28dd4663e41e0c154` | yes | yes, same |
| `contract-v0.3.0` | `602fe54e` | `ddea2526009c4faa9013d4bdb8ff54915666bb8f` | yes | yes, same |
| `p4-s2-contract` | `41b9008b` | `3533a65dab74ff84fddb6356f6b0ecb2d0958485` | yes | yes, same |
| `p4-s3-b-db` | `66b4e1f5` | `6f6bb8033857934056d297ddad37fa1bfca192db` | yes | yes, same |
| `p4-s3-backend` | `e01438a2` | `f27ae5f36e4f7a06926409da21c125171a788146` (HEAD) | yes | yes, same |
| `p4-s3-c-services` | `8a271bb8` | `532cff80cd7a2674d2349d57b0315e55029e9e98` | yes | yes, same |

Flag: three other local tags, `checkpoint-a`, `checkpoint-b` and `checkpoint-c`, are not on the remote (`git ls-remote --tags origin` lists only the six above). They do not match `contract-v*` or `p4-s*`. No tag exists only on the remote.

### 3.0.4 Contract against its tag

`git diff --stat contract-v0.3.0 HEAD -- contract/` prints nothing (exit 0). `contract/` at HEAD is identical to `contract-v0.3.0`.

---

## 3.1 Layout

### 3.1.1 Tree to depth 2

Excluding `.git`, `.venv`, `node_modules`, `dist` and caches. `.playwright-mcp/` (gitignored, screenshots and logs from phase C) is shown as a folder only.

```
.dockerignore  .gitattributes  .gitignore  .nvmrc  CLAUDE.md
.github/        scripts/  workflows/
.playwright-mcp/ (gitignored)
.superpowers/   sdd/   (contents ignored by .superpowers/sdd/.gitignore)
contract/       .python-version CLAUDE.md README.md openapi.json pyproject.toml uv.lock scripts/ tests/ wallet_contract/
docs/           CC_KICKOFF.md briefs/ checkpoints/ dev-notes/ superpowers/
frontend/       .npmrc CLAUDE.md DESIGN.md SCREENS.md index.html package.json package-lock.json public/ src/
                tsconfig.json vite.config.ts vite.config.test.ts vite.proxy.ts vite.proxy.test.ts vitest.config.ts
services/       .python-version Dockerfile pyproject.toml uv.lock tests/ wallet_services/
```

### 3.1.2 Docs folders

| Folder | Files (size in bytes) |
|---|---|
| `docs/briefs/` | `CC_Brief_P4_S2_Contract.md` (21192), `CC_Brief_P4_S3_Backend.md` (46987) |
| `docs/checkpoints/` | `p4-s2-context.md` (22717), `p4-s2.md` (19398), `p4-s3-b.md` (8699), `p4-s3-c.md` (9676), `p4-s3-context.md` (30450), `p4-s3-d.md` (10863), plus this file (untracked) |
| `docs/dev-notes/` | `IMPLEMENTATION_NOTES.md` (1397), `checkpoint-a.md` (22211), `checkpoint-b.md` (15833), `checkpoint-c.md` (39701), `p4-s2.md` (7922), `p4-s3.md` (24264) |

There is no brief for steps 4 or 5 in this repository; those steps live in the infrastructure repository.

---

## 3.2 The services package

### 3.2.1 Modules

| Module | Lines | Purpose |
|---|---|---|
| `services/wallet_services/__init__.py` | 0 | Package marker |
| `cli.py` | 139 | Entry point `wallet-services <command>`; self-check; dispatch |
| `settings.py` | 86 | Env var settings (`InitSettings`, `ServiceSettings`), role and database name constants |
| `common.py` | 68 | `base_app()` shared factory, `check_status()` for S1, `report_db_failure()` |
| `context.py` | 99 | Request ID and run ID context vars, `forward_headers()`, `RequestContextMiddleware` (metrics, 500 envelope) |
| `db.py` | 68 | Writer pool factory, `no_reset`, `classify_db_error()`, `status_for()` |
| `errors.py` | 58 | `ApiError`, `envelope_response()`, handlers for `ApiError` and `RequestValidationError` |
| `events.py` | 46 | `emit()` and `set_service()` |
| `http.py` | 18 | `make_client()` for service-to-service calls |
| `metrics.py` | 9 | Four Prometheus metrics |
| `account/app.py` | 63 | Account Service: A2 |
| `transaction/app.py` | 77 | Transaction Service: T1, `transfer.failed` / `transfer.rejected` emission |
| `transaction/logic.py` | 204 | Existence check (two A2 calls) and the transfer transaction |
| `dbinit/__init__.py` | 75 | `db-init` orchestration: `run()` |
| `dbinit/roles.py` | 93 | Roles, SCRAM passwords, `statement_timeout`, database owner and CONNECT |
| `dbinit/scram.py` | 89 | SCRAM-SHA-256 verifier build and check |
| `dbinit/migrate.py` | 93 | Numbered migrations and `schema_migrations` |
| `dbinit/seed.py` | 57 | 1,000 seed accounts |
| `migrations/001_core.sql` | 31 | `accounts`, `transactions`, grants |

### 3.2.2 CLI dispatch

`services/wallet_services/cli.py:119-135`. `main()` takes exactly one argument (else prints `USAGE` and returns 2, line 121-123). Then:

- `self-check` -> `_self_check()` (line 125-126)
- `db-init` -> `_db_init()` (line 127-128)
- `account`, `transaction` -> `_serve(command)` (line 129-130)
- `STEP_6_COMMANDS = {"query", "notification"}` (line 18): line 131-133 prints `"{command}: built in services phase step 6"` to stderr and returns 2.
- Anything else: `USAGE` to stderr, return 2 (line 134-135).

`USAGE` (line 17) already lists `query|notification`. `raise SystemExit(main())` (line 139); the console script is `wallet-services = "wallet_services.cli:main"` (`services/pyproject.toml:17-18`), so the return value is the exit code. Tested in `services/tests/unit/test_cli.py:77`.

`_serve()` (line 92-116) picks the app with an `if is_transaction ... else` (line 102-105). It passes `need_account_url=is_transaction` to `load_service_settings` (line 98). uvicorn arguments: `host="0.0.0.0"`, `port=settings.port`, `loop="asyncio"`, `http="h11"`, `workers=1`, `access_log=False`, `lifespan="on"` (line 106-115). No `timeout_keep_alive` is passed.

### 3.2.3 App construction

One shared factory plus one module per service. `common.base_app(service, lifespan)` (`services/wallet_services/common.py:50-68`) builds the `FastAPI` (no docs or OpenAPI routes), installs the handlers, adds `RequestContextMiddleware`, `/healthz`, the service's own S1 path and mounts `/metrics`. Each service module has its own `create_app(settings, *, pool_factory=..., [transport=...])` that defines a lifespan, calls `base_app` and adds routes.

Shape a third and fourth service would copy (from `services/wallet_services/account/app.py:35-63`):

```python
def create_app(settings: ServiceSettings, *, pool_factory: PoolFactory = create_writer_pool) -> FastAPI:
    events.set_service(ServiceName.ACCOUNT.value)

    @asynccontextmanager
    async def lifespan(app: FastAPI) -> AsyncIterator[None]:
        app.state.pool = await pool_factory(settings)
        events.emit("service.started", port=settings.port)
        try:
            yield
        finally:
            events.emit("service.stopping")
            await app.state.pool.close()

    app = base_app(ServiceName.ACCOUNT, lifespan)

    @app.get("/api/accounts/{account_id}")
    async def get_account(...): ...
    return app
```

The Transaction Service adds `app.state.client = make_client(account_url, transport=transport)` in its lifespan (`transaction/app.py:52-60`). S1 reads `request.app.state.pool` (`common.py:65`), so every service must set `app.state.pool`. `ServiceName.QUERY` and `ServiceName.NOTIFICATION` already exist in the contract (`contract/wallet_contract/models/status.py:9-13`).

### 3.2.4 Settings

`services/wallet_services/settings.py`.

| Variable | Read by | Required | Default | Line |
|---|---|---|---|---|
| `WALLET_INIT_HOST` | `db-init` | yes | none | 71 |
| `WALLET_INIT_PORT` | `db-init` | yes | none | 72 |
| `WALLET_SUPERUSER_PASSWORD` | `db-init` | yes | none | 73 |
| `WALLET_OWNER_PASSWORD` | `db-init` | yes | none | 23, 74 |
| `WALLET_WRITER_PASSWORD` | `db-init`; `account`, `transaction` | yes | none | 24, 74, 85 |
| `WALLET_READER_PASSWORD` | `db-init` only | yes for `db-init` | none | 25, 74 |
| `WALLET_POOL_HOST` | `account`, `transaction` | yes | none | 81 |
| `WALLET_POOL_PORT` | `account`, `transaction` | yes | none | 82 |
| `WALLET_PORT` | `account`, `transaction` | no | `8000` (`DEFAULT_PORT`, line 20) | 83 |
| `WALLET_ACCOUNT_URL` | `transaction` only | yes when `need_account_url` | none | 84 |

`ServiceSettings` (line 41-47) has `pool_host`, `pool_port`, `port`, `account_url`, `writer_password`. There is no reader password field on `ServiceSettings`, no separate read host or port, and no Notification Service URL setting. `db-init` does read `WALLET_READER_PASSWORD` to set the reader role's password. Constants: `POOL_DB_RW = "wallet_rw"`, `POOL_DB_RO = "wallet_ro"` (line 18-19); `POOL_DB_RO` is defined but not used anywhere in `services/wallet_services/`. The Dockerfile also sets `WALLET_PORT=8000` (`services/Dockerfile:36`).

### 3.2.5 Pool and HTTP client

Pool, `services/wallet_services/db.py:34-47`, `create_writer_pool(settings)`:

```python
asyncpg.create_pool(host=settings.pool_host, port=settings.pool_port, user=WRITER_ROLE,
    database=POOL_DB_RW, password=settings.writer_password, min_size=0, max_size=POOL_MAX_SIZE,  # 10
    timeout=CONNECT_TIMEOUT_S,  # 2
    statement_cache_size=0, reset=no_reset)
```

Not passed, so asyncpg defaults apply: `max_queries=50000`, `max_inactive_connection_lifetime=300.0` (`services/.venv/Lib/site-packages/asyncpg/pool.py:1203-1206`; CC-100 keeps 300 s on purpose). Every acquire passes `timeout=ACQUIRE_TIMEOUT_S` (2): `account/app.py:26`, `transaction/logic.py:189`, `common.py:33`.

HTTP client, `services/wallet_services/http.py:10-18`, `make_client(base_url, *, transport=None)`:

```python
httpx2.AsyncClient(base_url=base_url, timeout=httpx2.Timeout(SERVICE_TIMEOUT_S),  # 2.0
    trust_env=False, transport=transport if transport is not None else httpx2.AsyncHTTPTransport(retries=0))
```

### 3.2.6 Events and metrics

`emit(event_type, **attrs)` (`services/wallet_services/events.py:29-46`) builds a contract `EventEnvelope` with `service` (set by `set_service`), `run_id` and `request_id` from context vars, and writes one JSON line to stdout. Any error increments `wallet_events_dropped_total` and writes one stderr line; it never raises.

Event types emitted today:

| Event | Where | Attributes |
|---|---|---|
| `service.started` | `account/app.py:42`, `transaction/app.py:54` | `port` |
| `service.stopping` | `account/app.py:46`, `transaction/app.py:58` | none |
| `db.failed` | `common.py:26` (A2 via `account/app.py:56`, S1 via `common.py:36`) | `route` (`a2`, `s1`), `code`, `exception`, `sqlstate` |
| `request.failed` | `context.py:94` | `exception` |
| `transfer.rejected` | `transaction/app.py:27` | `code` |
| `transfer.failed` | `transaction/app.py:30-36` | `code`, `phase`, `exception`, `sqlstate` |
| `upstream.failed` | `transaction/logic.py:97` | `reason`, `exception` |
| `init.failed` | `dbinit/__init__.py:72`, `cli.py:81` | `step`, `exception`, `sqlstate` |
| `init.completed` | `dbinit/__init__.py:74` | the seven counts in 3.5.2 |

Metrics, `services/wallet_services/metrics.py`. prometheus-client appends `_total` to counters on exposition.

| Name in code | Exposed as | Type | Labels | Buckets |
|---|---|---|---|---|
| `wallet_requests` (line 5) | `wallet_requests_total` | Counter | `route`, `status` | n/a |
| `wallet_request_seconds` (line 6) | `wallet_request_seconds` | Histogram | `route` | prometheus-client default (none passed) |
| `wallet_db_errors` (line 7) | `wallet_db_errors_total` | Counter | `code` | n/a |
| `wallet_upstream_errors` (line 8) | `wallet_upstream_errors_total` | Counter | `reason` | n/a |
| `wallet_events_dropped` (line 9) | `wallet_events_dropped_total` | Counter | none | n/a |

`route` is the route template, or `unmatched` (`context.py:50-52`). Requests and duration are recorded in the middleware's `finally` (`context.py:96-99`). There is no `notifications_dropped_total` metric anywhere in `services/`. `/metrics` is mounted with `make_asgi_app()` (`common.py:67`) on the default registry, so it already serves process and platform collectors plus the five metrics above on every service.

### 3.2.7 `/healthz` and S1

| Route | Path | Response model | Status decided by |
|---|---|---|---|
| healthz | `GET /healthz` (`common.py:57-60`) | none, returns `{"status": "ok"}` | Always 200; never touches the database |
| S1 | `GET /api/status/{service.value}` (`common.py:63-65`), an exact path per service | `ServiceStatus` | `check_status()` (`common.py:29-47`): one `SELECT pg_is_in_recovery()` after `pool.acquire(timeout=2)`. Any exception -> `db_reachable=False`, `db_role=unknown`, `latency_ms=None`, 200, plus `db.failed` and `wallet_db_errors_total`. Success -> `db_role` `replica` if true else `primary`, `latency_ms` measured from before acquire |

The Account Service serves only `/api/status/account`, the Transaction Service only `/api/status/transaction` (tested in `services/tests/unit/test_apps.py:150-155`).

### 3.2.8 `transfer.failed` and its `phase`

`transfer.failed` is emitted only in `services/wallet_services/transaction/app.py:30-36`, from `_report()`, when the `ApiError` status is 500 or higher. Below 500 the event is `transfer.rejected` with only `code` (line 26-28), so `phase` is not emitted for 4xx.

All `phase` values that exist:

| Value | Set at | Status and code | Cause | Emitted as |
|---|---|---|---|---|
| `None` | `transaction/app.py:68` | 422 `SAME_ACCOUNT` | equal IDs | `transfer.rejected` |
| `existence_check` | `transaction/logic.py:105` | 404 `ACCOUNT_NOT_FOUND` | an A2 call returned 404 | `transfer.rejected` |
| `existence_check` | `transaction/logic.py:107` | 503 `UPSTREAM_UNAVAILABLE` | `httpx2.TimeoutException`, `ConnectError`, `TransportError`, non-200, or a body that fails `Account` validation (`logic.py:75-92`) | `transfer.failed`, `exception` and `sqlstate` are `None` (no `cause` is passed) |
| `db` | `transaction/logic.py:139, 147, 149, 182` | 404, 422, 422, 409 | missing row under lock, currency mismatch, insufficient funds, idempotency conflict | `transfer.rejected` |
| `db` | `transaction/logic.py:201-204` | 503 `DB_UNAVAILABLE` or 500 `INTERNAL_ERROR` per `classify_db_error` | any other `Exception` from `pool.acquire`, connect, any query, or `_answer_repeat` | `transfer.failed` |
| `commit` | `transaction/logic.py:196-200` | always 500 `INTERNAL_ERROR` (`commit_sent=True`, `db.py:52-54`) | any exception from `tr.commit()` (`logic.py:163-166`, wrapped as `_CommitFailed`) | `transfer.failed` |

The four cases:

| Case | What happens today | Distinguishable? |
|---|---|---|
| Pool acquire timeout (all 10 busy) | `asyncio.wait_for` in `asyncpg/pool.py:1016-1017` raises `TimeoutError` -> `phase="db"`, `exception="TimeoutError"`, 503 | No |
| Connect timeout (new connection) | the connect happens inside the same `acquire` (`asyncpg/pool.py:186-189`, `_acquire_impl` at 995-998), bounded by both the pool's `timeout=2` and the acquire's `timeout=2`; either way `TimeoutError` -> `phase="db"`, 503 | No, identical to the row above |
| Error during a query | `phase="db"`, exception class and SQLSTATE vary (for example `QueryCanceledError` / `57014`, `ConnectionResetError`) | Only partly, from `exception`/`sqlstate`; a query that times out client side would also be `TimeoutError` |
| Error during COMMIT | `phase="commit"`, 500 | Yes |

The line that would have to change: `services/wallet_services/transaction/logic.py:189` (`async with pool.acquire(timeout=ACQUIRE_TIMEOUT_S) as conn:`) sits in the same `try` as every query, and the single `except Exception` at line 201-204 assigns `phase="db"` to all of it. Separating `acquire` from `connect` also needs a change in how the connection is obtained, because asyncpg does the connect inside `acquire()` with no hook between queue wait and connect. Note that `ACQUIRE_TIMEOUT_S` and `CONNECT_TIMEOUT_S` are both 2 (`db.py:14-15`), so the outer `wait_for` and the inner connect timeout race.

### 3.2.9 Error mapping (D166)

`classify_db_error(exc, *, commit_sent=False)` in `services/wallet_services/db.py:50-64`:

| Condition | Code | Line |
|---|---|---|
| `commit_sent=True` | `INTERNAL_ERROR` | 52-54 |
| `TimeoutError` or `OSError` | `DB_UNAVAILABLE` | 55-56 |
| `asyncpg.InterfaceError` with "closed" in the message | `DB_UNAVAILABLE` | 57-58 |
| SQLSTATE class `08`, or in `{57P01, 57P02, 57P03, 57014, 25006, 53300}` | `DB_UNAVAILABLE` | 19, 59-61 |
| `PostgresError` whose message contains `query_wait_timeout` or `pgbouncer` | `DB_UNAVAILABLE` | 21, 62-63 |
| anything else | `INTERNAL_ERROR` | 64 |

`status_for(code)`: 503 for `DB_UNAVAILABLE`, else 500 (`db.py:67-68`). `25006` is `read_only_sql_transaction`, so a write that reaches a replica already maps to 503 `DB_UNAVAILABLE`.

Upstream (A2 from T1): every failure kind is 503 `UPSTREAM_UNAVAILABLE`; any 404 wins over a failure (`transaction/logic.py:101-107`).

Envelopes: `ApiError` handler (`errors.py:44-46`), validation -> 422 `VALIDATION_ERROR` (`errors.py:49-53`), any unhandled exception before the response starts -> 500 `INTERNAL_ERROR` with `request.failed` (`context.py:91-95`). Every envelope carries the request ID from the context var.

### 3.2.10 Unmatched paths

No handler for Starlette's `HTTPException` is installed (`errors.py:56-58` registers only `ApiError` and `RequestValidationError`). Probed with the Account app and the unit test fakes, through `fastapi.testclient`:

| Request | Status | Body |
|---|---|---|
| `GET /nope` | 404 | `{"detail":"Not Found"}` (not an envelope) |
| `GET /api/query/accounts` | 404 | `{"detail":"Not Found"}` |
| `POST /api/accounts` | 404 | `{"detail":"Not Found"}` (path has no POST route on this app, so 404, not 405) |
| `GET /api/accounts/not-a-uuid` | 422 | envelope, `VALIDATION_ERROR` |

The metric records these as `wallet_requests_total{route="unmatched",status="404"}`. The frontend's `classify()` treats a non-envelope body as `unknown/unparseable` (`frontend/src/lib/api.ts:117`).

---

## 3.3 The contract

### 3.3.1 Versions

- Package: `wallet-contract` `0.3.0` (`contract/pyproject.toml:3`).
- FastAPI `version="0.1.0"` (`contract/wallet_contract/app.py:38`), the HTTP API version, independent of the package.
- Spec: `contract/openapi.json`.

### 3.3.2 Routes

IDs from `frontend/SCREENS.md:15-32` and the route descriptions in `contract/wallet_contract/app.py`. Every route also lists 500 `INTERNAL_ERROR` (`contract/wallet_contract/responses.py:195`). Stub routes return 501, deliberately undocumented.

| ID | Method | Path | Owner | Request | Response (2xx) | Errors listed |
|---|---|---|---|---|---|---|
| A1 | POST | `/api/accounts` | Account | `AccountCreate` | 201 `Account`; 200 repeat | 409 IDEMPOTENCY_CONFLICT; 422 VALIDATION_ERROR; 503 DB_UNAVAILABLE |
| A2 | GET | `/api/accounts/{account_id}` | Account | path UUID | `Account` | 404 ACCOUNT_NOT_FOUND; 422; 503 DB_UNAVAILABLE |
| T1 | POST | `/api/transfers` | Transaction | `TransferCreate` | 201 `Transfer`; 200 repeat | 404 ACCOUNT_NOT_FOUND; 409; 422 VALIDATION_ERROR, SAME_ACCOUNT, CURRENCY_MISMATCH, INSUFFICIENT_FUNDS; 503 DB_UNAVAILABLE, UPSTREAM_UNAVAILABLE |
| T2 | POST | `/api/topups` | Transaction | `TopUpCreate` | 201 `TopUp`; 200 repeat | 404 ACCOUNT_NOT_FOUND; 409; 422; 503 DB_UNAVAILABLE |
| T3 | GET | `/api/transactions/{transaction_id}` | Transaction | path UUID | `Transaction` | 404 TRANSACTION_NOT_FOUND; 422; 503 DB_UNAVAILABLE |
| Q1 | GET | `/api/query/accounts` | Query | `limit` 1..50 default 50, `cursor` | `AccountSummaryPage` | 422; 503 DB_UNAVAILABLE |
| Q2 | GET | `/api/query/accounts/{account_id}` | Query | path UUID | `Account` | 404 ACCOUNT_NOT_FOUND; 422; 503 |
| Q3 | GET | `/api/query/accounts/{account_id}/transactions` | Query | `direction` in/out (optional), `limit` 1..100 default 20, `cursor` | `HistoryPage` | 404; 422; 503 |
| Q4 | GET | `/api/query/transactions/{transaction_id}` | Query | path UUID | `Transaction` | 404 TRANSACTION_NOT_FOUND; 422; 503 |
| Q5 | GET | `/api/query/accounts/{account_id}/summary` | Query | `month` `YYYY-MM` (required) | `MonthSummary` | 404; 422; 503 |
| Q6 | GET | `/api/query/accounts/{account_id}/export.csv` | Query | `from`, `to` dates (required) | `text/csv` | 404; 422; 503 (envelope as JSON) |
| Q7 | GET | `/api/query/accounts/{account_id}/recipients` | Query | `limit` 1..10 default 5 | `RecipientList` | 404; 422; 503 |
| N1 | POST | `/internal/notifications` | Notification | `NotificationCreate` (`contract/wallet_contract/models/internal.py:15-21`) | not defined | not defined; not in `openapi.json` |
| N2 | GET | `/api/notifications` | Notification | `account_id` (required), `limit` 1..100 default 20, `cursor` | `NotificationPage` | 422; 503 |
| N3 | POST | `/api/notifications/read` | Notification | `MarkReadRequest` | `MarkReadResult` | 422; 503 (README rule 13: unknown `up_to_id` is 422) |
| L1 | GET | `/api/loadgen/status` | Load Generator | none | `LoadgenStatus` | 500 only |
| S1 | GET | `/api/status/{service}` | each service, its own exact path | `service` in account, transaction, query, notification | `ServiceStatus` | 422 VALIDATION_ERROR |

Not in the contract: `/healthz` and `/metrics` (README rule 5).

### 3.3.3 Overlapping paths and prefixes

No exact path is served by two services. Prefixes that matter for one Ingress:

1. `/api/status/` is shared by all four services. Each service serves one exact path. Ingress needs four `Exact` rules (README rule 11, G9), not a prefix.
2. The Transaction Service owns three top-level prefixes: `/api/transfers`, `/api/topups`, `/api/transactions`. No other service uses them.
3. `/api/accounts` (Account) and `/api/query/accounts` (Query) do not overlap as path-segment prefixes. `/api/query/transactions` (Query) and `/api/transactions` (Transaction) do not overlap either.
4. `/api/notifications` (Notification) and `/internal/notifications` (Notification, N1). `/internal/` must not be routed by the Ingress.
5. `/api/loadgen` is the Load Generator's.
6. A bare `/api` prefix rule would overlap all of the above.
7. The Ingress `Prefix` path type matches by path segment, so `/api/accounts` would not match `/api/accountsX`. Not checked against the infrastructure repository.

### 3.3.4 Q1, and the Query Service's balance read

Q1 (`contract/wallet_contract/app.py:173-182`): `limit: int` with `ge=1, le=50`, default 50; `cursor: str | None`. Response `AccountSummaryPage` = `{items: [{id, owner_name, currency}], next_cursor: str | null}` (`models/query.py:36-43`, `pagination.py:147-151`). The contract declares no ordering and no cursor format; the cursor is "opaque". The ordering `created_at, id` comes from the P4-S3 brief (`docs/briefs/CC_Brief_P4_S3_Backend.md:114`), not from the contract. The frontend calls it with `limit=50` only and never passes a cursor (`frontend/src/app/queries.ts:31`).

Q2 (`app.py:185-192`) is the Query Service's balance read: `GET /api/query/accounts/{account_id}`, response `Account`, same model as A2. Difference from A2: replica, description "May lag; compare updated_at". A2 is on the Account Service and reads the primary.

### 3.3.5 N1

- Path constant `N1_PATH = "/internal/notifications"` (`contract/wallet_contract/models/internal.py:12`).
- Body `NotificationCreate` (`internal.py:15-21`): `transaction_id: UUID`, `account_id: UUID` ("the account that receives the notification"), `message: str` 1..280, `amount: MoneyOut`. `extra="forbid"`. No `id` field, so the body has no idempotency key of its own other than `transaction_id`.
- Response: not defined anywhere in the contract (no response model, no status).
- Caller: the Transaction Service, after it has returned 201.
- README rule 6 (`contract/README.md:54`): "N1 runs after the response. The Transaction Service commits, returns 201, and then calls `POST /internal/notifications` through FastAPI `BackgroundTasks` with a 2s timeout and no retry. A failure is logged and counted in `notifications_dropped_total`. It never changes the transfer result. A notification lost between commit and call is an accepted limitation, stated in the methodology."
- The rule names only transfers ("commits, returns 201"). Whether a top-up (T2) also sends N1 is not stated. `SCREENS.md:297` says notifications are "transfer notices".
- `money.py:19` notes that `MoneyOut` accepts a string when it arrives in an internal N1 call.

### 3.3.6 T2, T3, A1

- T2 `TopUpCreate` (`models/transactions.py:143-150`): `id: ClientId` (UUIDv4), `account_id: UUID`, `amount: TopUpAmount` (positive, max 2 decimals on input, at most `10000.00`). `extra="forbid"`. No sender account. Response `TopUp`: `id`, `account_id`, `amount`, `balance_after`, `updated_at`, `created_at`. Idempotency: `IDEMPOTENCY_RULE` (`idempotency.py:162-166`): same `id` and same payload returns 200 and the original result; a different payload returns 409. README rule 2: no Account Service call; `UPDATE accounts ... RETURNING` touching zero rows is 404 `ACCOUNT_NOT_FOUND`; T2 never returns `UPSTREAM_UNAVAILABLE`.
- T3: lookup by path `transaction_id` UUID, primary. Response `Transaction` (`models/transactions.py:169-183`): `id`, `kind` (`transfer`/`topup`), `from_account_id` (null for top-up), `from_name` (null for top-up), `to_account_id`, `to_name`, `amount`, `reference`, `created_at`. Names joined at query time (README rule 14).
- A1 `AccountCreate` (`models/accounts.py:75-82`): `id: ClientId | None` (optional, G4), `owner_name` stripped 1..80, `currency: Literal["MYR"]` default `"MYR"`. `extra="forbid"`. A new account's ID is the client's UUIDv4 when given. When omitted, the contract says nothing about how the server makes one; `ACCOUNT_ID_NOTE` only warns that a retry can then create a duplicate. The frontend always sends one (`frontend/src/pages/OpenAccountPage.tsx:72`). A1 returns 201 `Account`, or 200 on a repeat.

### 3.3.7 An error code for "Query Service reached a primary"

None. `ErrorCode` (`contract/wallet_contract/errors.py:9-21`) has `VALIDATION_ERROR`, `SAME_ACCOUNT`, `CURRENCY_MISMATCH`, `INSUFFICIENT_FUNDS`, `ACCOUNT_NOT_FOUND`, `TRANSACTION_NOT_FOUND`, `IDEMPOTENCY_CONFLICT`, `DB_UNAVAILABLE`, `UPSTREAM_UNAVAILABLE`, `INTERNAL_ERROR`. The only code the Query routes list besides 404/422 is 503 `DB_UNAVAILABLE` (retryable true). Using it for a primary-guard refusal fits the existing contract without a change; a new code would need a contract release and a frontend `ERROR_CODES` update (`frontend/src/lib/api.ts:12-27` fails typecheck otherwise).

### 3.3.8 Rules about Query, notifications, top-ups and accounts

From `contract/README.md`:

- Rule 2 (line 50): top-up without Account Service call; zero-row update -> 404; never `UPSTREAM_UNAVAILABLE`.
- Rule 3 (line 51): rejected attempts write nothing; top-ups are rows too, so T3 finds both.
- Rule 4 (line 52): transfer, top-up and account IDs are client UUIDv4; idempotency rule.
- Rule 6 (line 54): N1 after the response, BackgroundTasks, 2 s, no retry, `notifications_dropped_total`.
- Rule 7 (line 55): Query endpoints read from the replica only; T3 from the primary.
- Rule 10 (line 58): TIMESTAMPTZ; Q5 in `Asia/Kuala_Lumpur`.
- Rule 11 (line 59): S1 per service, exact path.
- Rule 12 (line 60): Q6 stops at 10,000 rows with `# truncated at 10000 rows`.
- Rule 13 (line 61): N3 marks read every notification for the account created at or before `up_to_id`; unknown `up_to_id` is 422.
- Rule 14 (line 62): T3 and Q4 join names at query time; `from_name` null for a top-up.
- Rule 15 (line 63): Q3 `direction=in` is received transfers and top-ups, `out` is sent transfers; Q5 `money_in` includes top-ups.

From `docs/CC_KICKOFF.md`:

- Line 25: reads for balances and history go to a replica, which can lag.
- Line 147-149: models for every endpoint; N1 internal model excluded from the public spec; idempotency on T1, T2, A1.
- Section 6.2 items 3, 5, 6 (line 166-169): the same as README rules 4, 6, 7.
- Section 6.2 item 8 (line 171): "Connection pool pre-ping is allowed and is stated in the methodology." This conflicts with README rule 9 and D113 ("no pre-ping"); the README and the P4-S3 brief are the later sources.
- Section 10 item 5 (line 340): "real notifications" are out of scope for the kickoff phases.

From `frontend/SCREENS.md`:

- Line 29-30: N2 and N3 read from "Notification DB". D114 (P4-S3 brief line 86) says the Notification Service uses `wallet_writer`, which reaches the `wallet` database through `wallet_rw`. Whether notifications live in their own database is not settled anywhere in this repository.
- 1.5 (line 56-65): N2 unread count polled every 30 s.
- 1.7: read-your-writes after T2 uses `balance_after` and `updated_at`.
- 1.8 (line 95-97): the picker lists the first 50 accounts from Q1; after a reseed the saved account may no longer exist.
- 4.6: notifications are "transfer notices", each links to a receipt; "Mark all as read" sends the newest ID shown.
- 4.7: A1 Check status uses A2 on the primary with the same ID.

From `docs/briefs/CC_Brief_P4_S3_Backend.md`: line 33-34 (step 6 scope), line 86 (D114 roles), line 114 (Q1 order `created_at, id`), line 289 ("Indexes for history queries come with the Query Service in a later migration"), line 311 (balances are put back by the reset mode, step 6).

### 3.3.9 Does step 6 need a contract change?

Listed, not decided.

| Item | Needs a change? | Reason |
|---|---|---|
| Q1 to Q7 models and routes | No | All defined in `contract-v0.3.0` |
| Q1 ordering `created_at, id` | Optional | Not stated in the contract; a description edit would change `openapi.json` |
| Query primary guard error | No if `DB_UNAVAILABLE` is used | Yes if a new code is wanted (also frontend `ERROR_CODES`) |
| N1 request | No | `NotificationCreate` exists |
| N1 response and status | Possibly | No response model or status is defined; a services-only choice is possible since N1 is internal |
| N1 for top-ups | Possibly | Contract and kickoff speak only of transfers |
| N2, N3 | No | Models exist |
| `notifications_dropped_total` | No | A metric, not part of the API |
| T2, T3, A1 | No | Models and errors exist |
| A1 without client `id` | Possibly | Server-generated ID behaviour is not described |
| `wallet_contract` version pin | Only if any of the above changes | `cli.py:53` and the workflow (line 206) both hard-code `0.3.0` |

---

## 3.4 Database

### 3.4.1 Migrations

Only one file: `services/wallet_services/migrations/001_core.sql`.

`accounts` (line 4-11):

| Column | Type | Null | Default | Constraint |
|---|---|---|---|---|
| `id` | uuid | NOT NULL (PK) | none | PRIMARY KEY |
| `owner_name` | text | NOT NULL | none | CHECK length 1..80 |
| `currency` | char(3) | NOT NULL | `'MYR'` | |
| `balance` | numeric(19,4) | NOT NULL | none | CHECK `balance >= 0` |
| `created_at` | timestamptz | NOT NULL | `now()` | |
| `updated_at` | timestamptz | NOT NULL | `now()` | |

`transactions` (line 14-27):

| Column | Type | Null | Default | Constraint |
|---|---|---|---|---|
| `id` | uuid | NOT NULL (PK) | none | PRIMARY KEY |
| `kind` | text | NOT NULL | none | CHECK `kind IN ('transfer','topup')` |
| `from_account_id` | uuid | NULL allowed | none | FK `accounts(id)` |
| `to_account_id` | uuid | NOT NULL | none | FK `accounts(id)` |
| `amount` | numeric(19,4) | NOT NULL | none | CHECK `amount > 0` |
| `currency` | char(3) | NOT NULL | `'MYR'` | |
| `reference` | text | NULL allowed | none | CHECK null or length <= 140 |
| `from_balance_after` | numeric(19,4) | NULL allowed | none | |
| `to_balance_after` | numeric(19,4) | NOT NULL | none | |
| `created_at` | timestamptz | NOT NULL | `now()` | |

Table checks: `CHECK ((kind = 'transfer') = (from_account_id IS NOT NULL))` (line 25), `CHECK (from_account_id IS DISTINCT FROM to_account_id)` (line 26).

Indexes: only the two primary keys. No index on `transactions.from_account_id`, `to_account_id` or `created_at`, and none on `accounts.created_at`.

Grants (line 30-31): `SELECT, INSERT, UPDATE ON accounts, transactions TO wallet_writer`; `SELECT ON accounts, transactions TO wallet_reader`. No DELETE to anyone. Owner is `wallet_owner` (applied as that role).

`schema_migrations` is created by code, not a file (`dbinit/migrate.py:18-25`): `version int PK`, `name text NOT NULL`, `sha256 text NOT NULL`, `applied_at timestamptz NOT NULL DEFAULT now()`. No grant to writer or reader.

### 3.4.2 Top-ups and notifications

- `transactions` can already store a top-up: `kind` allows `'topup'`, `from_account_id` and `from_balance_after` are nullable, and the check at line 25 requires `from_account_id IS NULL` for a top-up. The T1 insert hard-codes `'transfer'` (`transaction/logic.py:31`).
- No notifications table exists in any migration.

### 3.4.3 How a migration is recorded and picked up

`services/wallet_services/dbinit/migrate.py`:

- Files are found in `MIGRATIONS_DIR` (`cli.py:14`, the package's `migrations/` folder) by `^(?P<version>[0-9]{3})_(?P<name>[a-z0-9_]+)\.sql$` (line 16, 48-52), sorted by version.
- `plan()` (line 55-68) refuses two files with the same version, a recorded version whose file is gone, and a recorded version whose SHA-256 of the raw bytes differs. It returns unrecorded files in order.
- `apply_migrations()` (line 76-93) creates `schema_migrations` if missing, then for each pending file opens a transaction, takes `pg_advisory_xact_lock(0x77616C6C6574)`, re-checks, runs the whole file with `conn.execute(file.sql)`, and inserts `(version, name, sha256)`.
- A `002_<name>.sql` dropped into `services/wallet_services/migrations/` would be picked up by the next `db-init` and by `self-check` (`cli.py:15, 33-37`). Because the SHA-256 is of raw bytes, `.gitattributes` `eol=lf` matters: a CRLF checkout would change the hash of `001_core.sql`.

---

## 3.5 `db-init`

### 3.5.1 Entry and settings

`cli._db_init()` (`services/wallet_services/cli.py:70-89`) -> `load_init_settings()` -> `asyncio.run(dbinit.run(settings))` (`services/wallet_services/dbinit/__init__.py:34-75`). No argument parsing: `main()` accepts exactly one argument, so `db-init --reset` today prints usage and exits 2.

Environment: `WALLET_INIT_HOST`, `WALLET_INIT_PORT`, `WALLET_SUPERUSER_PASSWORD`, `WALLET_OWNER_PASSWORD`, `WALLET_WRITER_PASSWORD`, `WALLET_READER_PASSWORD` (`settings.py:68-75`). It knows exactly one address, `WALLET_INIT_HOST:WALLET_INIT_PORT`, documented as HAProxy's write port (`dbinit/__init__.py:3`). It refuses to continue if `pg_is_in_recovery()` is true there (line 45-47). It has no replica addresses and no PgBouncer address.

### 3.5.2 Steps and counts

1. `connect_superuser`: `postgres` to database `postgres` (line 43).
2. `check_primary` (line 45-47).
3. For each of `wallet_owner`, `wallet_writer`, `wallet_reader`: `role:<name>`: `ensure_role`, `ensure_password` (SCRAM verifier), and for writer and reader `ensure_statement_timeout` (3s) (line 48-53).
4. `database`: `ensure_database` (create, owner, revoke PUBLIC CONNECT, grant CONNECT to the three roles) (line 54-57).
5. `connect_owner`: `wallet_owner` to `wallet` (line 61-62).
6. `migrations` (line 64-65).
7. `seed` (line 66-67).

`init.completed` counts (line 36-40): `roles_created`, `passwords_set`, `settings_changed`, `database_created`, `database_fixes`, `migrations_applied`, `accounts_inserted`. On failure, `init.failed` with `step`, `exception`, `sqlstate` (line 70-73).

### 3.5.3 Seed insert

`services/wallet_services/dbinit/seed.py:17-22`, run in one transaction (line 54-55):

```sql
INSERT INTO accounts (id, owner_name, currency, balance, created_at, updated_at)
SELECT id, owner_name, 'MYR', balance, at, at
FROM unnest($1::uuid[], $2::text[], $3::numeric[], $4::timestamptz[]) AS s (id, owner_name, balance, at)
ON CONFLICT (id) DO NOTHING
```

Values (`build_rows()`, line 41-48): `SEED_ACCOUNT_COUNT` = 1000 accounts; `id = seed_account_id(n)` (UUIDv5, `contract/wallet_contract/seed.py:242-244`); `owner_name` is one of the five `DEMO_NAMES` for n = 1..5, then `Seed account NNNN` (line 12, 37-38); `balance = 10000.0000`; `created_at = updated_at = 2026-01-01T00:00:00Z + n seconds`. Existing rows are never changed.

A reset would have to restore, for the 1,000 seed accounts: `balance = 10000.0000`, `updated_at = created_at` (the seed epoch plus n seconds), and the `owner_name`, `currency` and `created_at` above if they could have changed (no code path changes them today). It would also have to decide what to do with rows that are not seed rows: every `transactions` row (all reference accounts by FK), accounts opened through A1, and any notifications table rows. No role has a DELETE grant, so a reset that deletes needs to run as `wallet_owner` (the owner) or the superuser.

### 3.5.4 Existing reset code

None. A search for `reset` in `services/wallet_services/` finds only `no_reset` (the pool's release hook, `db.py:24-31`) and context var resets in `context.py:34-35`. No flag, no stub, no TODO. `seed.py:52` says "Existing rows are never changed", and the P4-S3 brief line 311 says putting balances back "is the reset mode's job (step 6)".

Where it would fit: a new module `services/wallet_services/dbinit/reset.py` beside `seed.py` (reusing `build_rows()`), called from `dbinit.run()` after the `seed` step on the owner connection (`dbinit/__init__.py:61-69`), with mode selection added to `cli.main()` (`cli.py:119-135`), which today rejects any second argument. Waiting for replicas to replay to the primary's WAL position would need replica addresses or a query through the primary (`pg_stat_replication`); `db-init` has neither setting today.

---

## 3.6 Tests

### 3.6.1 Layout

- `services/tests/conftest.py:6-13`: every test with the `db` keyword is skipped unless `WALLET_DB_TESTS=1`.
- Marker `db` declared in `services/pyproject.toml:79`; `asyncio_mode = "auto"` (line 78).
- `services/tests/db/test_db_init.py:9` and `services/tests/db/test_services.py:21`: `pytestmark = pytest.mark.db`. One module-scoped fixture at `test_services.py:55`.
- `services/tests/db/helpers.py`: connection settings come only from the environment (`WALLET_INIT_HOST`, `WALLET_INIT_PORT`, `WALLET_POOL_HOST`, `WALLET_POOL_PORT` and the password variables, line 14-35), with the message "source ~/.fyp-wallet-dev.env first". `run_db_init()` runs `python -m wallet_services.cli db-init` as a subprocess.
- `services/tests/unit/`: 11 test modules plus `fakes.py` (`FakeConn`, `FakePool`, `factory`, `SETTINGS`); apps are tested through `fastapi.testclient.TestClient` with a fake pool factory and an `httpx2` mock transport.
- `contract/tests/`: 10 modules; `conftest.py` provides a session `openapi_spec` fixture.

`~/.fyp-wallet-dev.env` (Windows home, `C:\Users\shawn\.fyp-wallet-dev.env`): exists, 4 lines, keys `WALLET_SUPERUSER_PASSWORD`, `WALLET_OWNER_PASSWORD`, `WALLET_WRITER_PASSWORD`, `WALLET_READER_PASSWORD`. It holds no host or port variables. No such file exists in the WSL home.

### 3.6.2 Baseline

Run through Git Bash with Windows `uv`, `-p no:cacheprovider`, `WALLET_DB_TESTS` unset:

| Command | Result |
|---|---|
| `services`: `uv run --frozen pytest -q -m "not db"` (the CI form) | 147 passed, 13 deselected, 4.50 s |
| `services`: `uv run --frozen pytest -q` | 147 passed, 13 skipped (conftest skip), 4.14 s |
| `contract`: `uv run --frozen pytest -q` | 195 passed, 2.74 s |

No failures. Database tests were skipped two ways: deselected with `-m "not db"`, and skipped by `conftest.py` because `WALLET_DB_TESTS` was unset. Frontend tests were not run (rule 3, and Node 25 on PATH is outside `engines`).

---

## 3.7 Frontend

### 3.7.1 Versions

From `frontend/package.json`, matching `frontend/package-lock.json` and installed `node_modules`:

| Package | Version |
|---|---|
| vite | 8.3.1 |
| react, react-dom | 19.3.0 |
| typescript | 5.9.3 |
| msw | 2.15.0 |
| openapi-fetch | 0.17.0 |
| openapi-typescript | 7.13.0 |
| @tanstack/react-query | 5.104.0 |
| react-router | 8.4.0 |
| vitest | 5.0.2 |

### 3.7.2 API client

`frontend/src/lib/api.ts`: one `openapi-fetch` client, `api = createApiClient()` (line 51), `baseUrl = ""` (line 42), so every request is same-origin `/api/...`. A middleware adds `AbortSignal.timeout(5000)` (line 30-34). No retry.

Mock or real: `frontend/src/main.tsx:28` loads MSW only when `import.meta.env.VITE_API_MOCK === "true"`. `vite.config.ts:9,12` defines that flag only in `--mode mock` (`npm run dev:mock`). Plain `npm run dev` runs against the real API through the proxy. `config.ts:10` exposes `flags.mock`.

Endpoints the UI calls:

| ID | Helper | Screen or component |
|---|---|---|
| A1 | `api.POST("/api/accounts")` | `pages/OpenAccountPage.tsx:71-72` |
| A2 | `readAccount` (`app/queries.ts:27`) | `app/activeAccount.tsx`, `app/AccountSwitcher.tsx` (Find by ID), `app/RecipientField.tsx`, `pages/OpenAccountPage.tsx` (Check status) |
| T1 | `api.POST("/api/transfers")` | `pages/SendPage.tsx:58-59` |
| T2 | `api.POST("/api/topups")` | `pages/TopUpPage.tsx:51-52` |
| T3 | `readTransactionPrimary` (`queries.ts:90`), `lib/api.ts:219-220` | `pages/ReceiptPage.tsx`, outcome "Check status" |
| Q1 | `readAccounts` (`queries.ts:31`), `limit=50` | `app/AccountSwitcher.tsx:67` (shell, every route), `app/RecipientField.tsx` |
| Q2 | `readQueryAccount` (`queries.ts:46`) | `app/balances.tsx` |
| Q3 | `readHistory` (`queries.ts:54-55`) | `pages/HomePage.tsx`, `pages/ActivityPage.tsx` |
| Q4 | `readTransaction` (`queries.ts:81-82`) | `pages/ActivityPage.tsx` (ID search), `pages/ReceiptPage.tsx` |
| Q5 | `readSummary` (`queries.ts:61-62`) | `pages/HomePage.tsx` |
| Q6 | plain link (`pages/ActivityPage.tsx:128`) | Activity export |
| Q7 | `readRecipients` (`queries.ts:67-68`) | `app/RecipientField.tsx` (Send) |
| N2 | `readUnreadCount` (`queries.ts:35-36`, `limit=1`), `readNotifications` (`queries.ts:95-96`) | `app/NotificationBell.tsx`, `pages/NotificationsPage.tsx` |
| N3 | `api.POST("/api/notifications/read")` | `pages/NotificationsPage.tsx:48` |
| L1 | `readLoadgen` (`queries.ts:42`) | `app/runStatus.tsx` |
| S1 | `readServiceStatus` (`queries.ts:102`) | `pages/StatusPage.tsx` |

### 3.7.3 First load and L1

`RunStatusProvider` (`frontend/src/app/runStatus.tsx:30-50`) polls L1 every 5 s (`AppConfig.tsx:6`), also in the background. Every other read goes through `useWalletQuery` (`app/useWalletQuery.ts:17-26`), which is disabled while `useFrozen()` is true, and `useFrozen()` is true until L1 has answered once (`runStatus.tsx:55-58`). So on first load L1 goes first; the other reads start only after L1 succeeds or fails. If L1 hangs, they wait up to the 5 s UI timeout.

After that, with an account saved: A2 for the active account (`activeAccount.tsx:35-36`), Q1 for the picker (`AccountSwitcher.tsx:67`), N2 `limit=1` for the bell (`NotificationBell.tsx`), and on `/` Q2, Q5 and Q3 `limit=5`.

L1 failure: `query.status === "error"` maps to `{known: true, running: false, reachable: false}` (`runStatus.tsx:44`). The UI behaves as idle, does not show the connection-lost banner for it (`meta: { tracksConnection: false }`, line 38), and `/status` shows the Load Generator as Unreachable (SCREENS 1.6).

### 3.7.4 Vite config

`frontend/vite.config.ts` (full):

```ts
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "VITE_");
  const mockMode = mode === "mock";
  return {
    plugins: [react(), tailwindcss()],
    define: mockMode ? { "import.meta.env.VITE_API_MOCK": JSON.stringify("true") } : {},
    server: { proxy: apiProxy(mockMode || env.VITE_API_MOCK === "true") },
  };
});
```

`frontend/vite.proxy.ts` (full):

```ts
export const API_TARGET = "http://localhost:8000";
export const apiProxy = (mockEnabled: boolean): Record<string, ProxyOptions> =>
  mockEnabled ? {} : { "/api": { target: API_TARGET, changeOrigin: false } };
```

So an `/api` proxy already exists, to `http://localhost:8000`, with `changeOrigin: false`, added in commit `0fc5a01` (`phase-b/3`). Tested in `frontend/vite.proxy.test.ts` and `frontend/vite.config.test.ts`. No `server.port` or `server.host` is set, so Vite's default port 5173 applies (`node_modules/vite/dist/node/chunks/node.js:778`) on its default host (localhost). The target is a hard-coded constant, not read from an env variable.

### 3.7.5 `.env` files

None. No `.env*` file exists in the repository root, `frontend/`, `services/` or `contract/`.

### 3.7.6 Vite proxy defaults (installed 8.3.1)

From `frontend/node_modules/vite/dist/node/chunks/node.js`:

- `changeOrigin`: only the string shorthand sets it to `true` (line 19739-19742). For an object entry, as here, Vite passes the options through and http-proxy's default is off: the `Host` header is rewritten only `if (options.changeOrigin)` (line 18803). With the committed `changeOrigin: false`, the backend sees `Host: localhost:5173`. An Ingress rule with a `host:` would not match that.
- Timeouts: none by default. The incoming socket timeout is set only `if (options.timeout)` (line 19070), and the outgoing request timeout only `if (options.proxyTimeout)` (line 19109, 19171).
- WebSockets: not proxied by default. The `upgrade` handler proxies only when `opts.ws` is set or the target starts with `ws:`/`wss:` (line 19780).
- `X-Forwarded-*`: added only with `xfwd` (line 19073).
- On a proxy error (target unreachable) Vite answers 502 `text/plain` with an empty body (line 19745-19750). The UI classifies that as `unknown`/`unparseable` (not an envelope).

---

## 3.8 CI and the image

### 3.8.1 `.github/workflows/wallet-services-image.yml`

- Triggers (line 19-28): `push` to `main` with paths `services/**`, `contract/**`, `.dockerignore`, `.github/workflows/wallet-services-image.yml`, `.github/scripts/contract-guard.sh`; and `workflow_dispatch`. A change under `frontend/` alone, or under `docs/`, does not trigger it.
- `concurrency: wallet-services-image`, `cancel-in-progress: false` (line 31-33). Top-level permissions `id-token: write`, `contents: read`.
- Job `test` (line 44-89), `if: github.ref == 'refs/heads/main'`, `ubuntu-24.04`, 15 min:
  1. `actions/checkout@fbc6f3992d24b796d5a048ff273f7fcc4a7b6c09` (v5.1.0), `fetch-depth: 0`.
  2. `.github/scripts/contract-guard.sh`.
  3. `astral-sh/setup-uv@c771a70e6277c0a99b617c7a806ffedaca235ff9` (v9.0.0), uv `0.12.19`, cache off.
  4. Contract tests: `uv run --frozen pytest -q` in `contract/`.
  5. Services unit tests: `uv run --frozen pytest -q -m "not db"` in `services/`.
  6. Tag: `version` from `services/pyproject.toml` by `sed`, `tag="${version}-${GITHUB_SHA::7}"` (line 79-89).
- Job `image` (line 91-211), needs `test`, 45 min, `id-token: write`:
  1. `actions/checkout@fbc6f399...` (v5.1.0).
  2. Check `vars.AWS_CI_ROLE_ARN` and `vars.AWS_ACCOUNT_ID`.
  3. `aws-actions/configure-aws-credentials@e1253824e5c10ff9df46874f81ed3ec929e19cfd` (v6.3.0), us-east-1.
  4. Refuse to overwrite an existing tag (`aws ecr-public describe-images`).
  5. `docker/setup-qemu-action@99012661954931238ded8c8b007157a8430204e1` (v4.4.0).
  6. `docker/setup-buildx-action@f87e5991a6d7451dcb8d9637bfbc97413f497069` (v4.4.1).
  7. ECR Public login.
  8. `docker buildx build --platform linux/amd64,linux/arm64 --file services/Dockerfile ... --push .`
  9. Check the index lists both platforms.
  10. Run `self-check` on each platform by its own manifest digest and require `.ok == true`, Python 3.13, `.wallet_contract == "0.3.0"` and `uvloop_importable == false` (line 206).
- The temporary OIDC claims step is gone. `git log` shows it added in `b38d8b3` and removed in `d444c55`; CC-098 records the file as byte-identical to `9d55fc7` again. No step mentions claims or tokens.

### 3.8.2 `.github/scripts/contract-guard.sh`

```bash
#!/usr/bin/env bash
# Fails when contract/ at HEAD differs from the nearest contract-v* tag (brief D3).
# Needs full history and tags: check out with fetch-depth: 0.
set -euo pipefail
tag="$(git describe --tags --match 'contract-v*' --abbrev=0)"
if ! git diff --quiet "$tag" HEAD -- contract/; then
  echo "contract/ differs from $tag; tag a new contract version first" >&2
  git diff --stat "$tag" HEAD -- contract/ >&2
  exit 1
fi
echo "contract/ matches $tag"
```

`git describe` finds the nearest tag reachable from HEAD, so the new `contract-v*` tag must be on a commit that is an ancestor of the pushed commit.

### 3.8.3 Workflow history

```
d444c55 p4-s3/19: remove the temporary OIDC claims step [skip ci]
b38d8b3 p4-s3/18: temporary step to show the OIDC token claims in CI
9d55fc7 p4-s3/17: GitHub Actions workflow to test, build and push the services image
```

### 3.8.4 Dockerfile and `.dockerignore`

`services/Dockerfile` (40 lines): `ARG PYTHON_IMAGE=public.ecr.aws/docker/library/python:3.13-slim-trixie@sha256:ae14d4ce...` (line 7); `FROM ghcr.io/astral-sh/uv:0.12.19@sha256:04d046b1... AS uv` (line 10); builder copies `contract/` and `services/` to `/src`, runs `cd services && uv sync --frozen --no-dev --no-editable` into `UV_PROJECT_ENVIRONMENT=/opt/venv` (line 12-26); final stage copies `/opt/venv`, runs as `10001:10001`, sets `PATH`, `PYTHONUNBUFFERED=1`, `PYTHONDONTWRITEBYTECODE=1`, `WALLET_PORT=8000`, `EXPOSE 8000`, `ENTRYPOINT ["wallet-services"]`, no `CMD` (line 28-40).

`.dockerignore`: allow-list. `*`, then `!contract/`, `!services/`, then excludes `**/.venv`, `**/__pycache__`, `**/.pytest_cache`, `**/*.pyc`, `**/dist`.

Migration files sit in the installed package: `/opt/venv/lib/python3.13/site-packages/wallet_services/migrations/` (hatchling includes non-Python files under `packages = ["wallet_services"]`; `cli.MIGRATIONS_DIR` resolves relative to `cli.py`). `docs/checkpoints/p4-s3-d.md:47` confirms the package copies are in that site-packages, and line 98-99 show `self-check` reporting `"migrations": ["001_core.sql"]` on both platforms.

### 3.8.5 Version

`services/pyproject.toml:3`: `version = "0.1.0"`. The image tag is `<version>-<sha7>`, so a new image from step 6 at the same version would be `0.1.0-<sha7>`.

---

## 3.9 Notes and conventions

### 3.9.1 Implementation notes

Last note: **CC-104**, in `docs/dev-notes/p4-s3.md:185`. The index file `docs/dev-notes/IMPLEMENTATION_NOTES.md` lists `p4-s3.md` as holding CC-078 to CC-104. Entries live in per-phase files, not in `IMPLEMENTATION_NOTES.md` itself (which is an index of 19 lines with a "Current state" block).

The last three entries (`docs/dev-notes/p4-s3.md`):

- CC-102 (line 171): the `starlette==1.7.0` constraint in `services/pyproject.toml` stays (user ruling d).
- CC-103 (line 178): step 4 pins `public.ecr.aws/i6w7o2q3/fyp/wallet-services:0.1.0-b38d8b3`, index `sha256:82f320065dc62c44d0d7f1e35926390a4353268eb15dba15ef9acb95560d8d93`; the workflow is not rerun for `d444c55` (ruling e).
- CC-104 (line 185): the user replaced the repository's `sub` value in the CI role's trust policy with the `@id` form, and confirmed the temporary step printed only decoded claims (ruling f).

The "Current state" block (`IMPLEMENTATION_NOTES.md:3-7`) still says phase P4-S3, stop 3 reached on 2026-11-04.

### 3.9.2 `git log --oneline -15`

```
f27ae5f p4-s3/21: exit check passed, rulings CC-099 to CC-104
0dc926c p4-s3/20: stop 3 checkpoint report for phase D and the exit check
d444c55 p4-s3/19: remove the temporary OIDC claims step [skip ci]
b38d8b3 p4-s3/18: temporary step to show the OIDC token claims in CI
9d55fc7 p4-s3/17: GitHub Actions workflow to test, build and push the services image
5163faf p4-s3/16: contract guard script for CI
de29527 p4-s3/15: services Dockerfile for linux/amd64 and linux/arm64
9e11489 p4-s3/14: allow-list .dockerignore for the services image
532cff8 p4-s3/13: stop 2 checkpoint report for phase C
3db94ff p4-s3/12: database tests for transfers, idempotency, deadlocks and the statement cache
bd006d8 p4-s3/11: Transaction Service with T1, service commands and unit tests
6fdab8d p4-s3/10: Account Service with A2
179d64f p4-s3/9: shared service pieces: pool, error mapping, envelopes, context, S1, metrics
6f6bb80 p4-s3/8: stop 1 checkpoint report for phases A and B
70d3ea5 p4-s3/7: database tests for db-init idempotence, logins and seed
```

Nothing has been committed in this repository since P4-S3 closed.

---

## 3.10 Library versions and defaults

### 3.10.1 Lock versions

| Package | `services/uv.lock` | `contract/uv.lock` | Same? |
|---|---|---|---|
| fastapi | 0.141.1 | 0.141.1 | yes |
| starlette | 1.7.0 | 1.7.0 | yes |
| pydantic | 2.13.5 | 2.13.5 | yes |
| pydantic-core | 2.46.5 | 2.46.5 | yes |
| asyncpg | 0.32.0 | not present | n/a |
| uvicorn | 0.54.0 | not present | n/a |
| h11 | 0.16.0 | 0.16.0 | yes |
| httpx2 | 2.13.1 | 2.13.1 (dev group) | yes |
| httpcore | not present | not present | n/a |
| httpcore2 | 2.13.1 | 2.13.1 | yes |
| prometheus-client | 0.26.0 | not present | n/a |
| anyio (not asked) | 4.16.0 | 4.15.1 | **differs** |

There is no `httpcore` in either lock: `httpx2` depends on `httpcore2` (`services/uv.lock`, `httpx2` entry). `anyio` differs between the locks; Starlette and httpx2 both run on it. The installed `services/.venv` matches the services lock (dist-info folders checked).

### 3.10.2 BackgroundTasks and keep-alive (installed source)

All paths under `services/.venv/Lib/site-packages/`.

- **When it runs.** `starlette/responses.py:167-172`: `Response.__call__` sends `http.response.start`, then `http.response.body`, then `if self.background is not None: await self.background()`. So the background task runs after the full body has been handed to the server, in the same request coroutine and the same event loop. When an endpoint returns a `Response` itself, as these services do (`JSONResponse`), FastAPI attaches the collected tasks only if the response has none: `fastapi/routing.py:711-713`.
- **How.** `starlette/background.py:19-23`: an `async def` task is awaited directly; a sync function goes to `run_in_threadpool`. `BackgroundTasks.__call__` runs tasks one after another (line 34-36).
- **Exception inside a task.** The exception propagates out of `Response.__call__` after the response has started. In this code it then passes through `RequestContextMiddleware`, which re-raises because `state["started"]` is true (`services/wallet_services/context.py:91-93`); through Starlette's exception middleware, which re-raises (`starlette/_exception_handler.py:43-53`, or `RuntimeError` at 55-56 if a handler matched); through `ServerErrorMiddleware`, which re-raises because the response started (`starlette/middleware/errors.py:180-186`); and reaches uvicorn's `run_asgi`, which logs "Exception in ASGI application" and, since the response started, closes the transport (`uvicorn/protocols/http/h11_impl.py:409-419`). The client already has its 201. No `request.failed` event is emitted, and the keep-alive connection is closed.
- **Side effect on metrics.** `RequestContextMiddleware` records `wallet_request_seconds` and `wallet_requests_total` in its `finally` after `await self.app(...)` returns (`context.py:89-99`), which is after the background task has finished. An N1 call added as a background task would add up to its 2 s timeout to T1's recorded duration, although the client has already received the response.
- **Keep-alive.** uvicorn's default `timeout_keep_alive` is 5 seconds (`uvicorn/config.py:234`; also `uvicorn/main.py:540` for `uvicorn.run`). `cli._serve()` does not override it (`cli.py:106-115`). The h11 protocol arms it in `uvicorn/protocols/http/h11_impl.py:326`.

---

## 4. Assumptions

| # | Assumption | Verdict | Evidence |
|---|---|---|---|
| 1 | Clean tree, `contract/` matches `contract-v0.3.0` | Holds | `git status --porcelain` empty; `git diff --stat contract-v0.3.0 HEAD -- contract/` empty (3.0.2, 3.0.4) |
| 2 | `query` and `notification` exist only as subcommands that exit 2 | Holds | `cli.py:18, 131-133`; no `query/` or `notification/` package; `ServiceName.QUERY`/`NOTIFICATION` exist only in the contract |
| 3 | Account and Transaction share one app factory | Partly | They share `common.base_app()` (`common.py:50-68`), but each has its own `create_app()` module and `cli._serve()` chooses with an if/else (`cli.py:102-105`) |
| 4 | `transfer.failed` has `phase`, and nothing separates acquire timeout from connect timeout | Holds | `transaction/app.py:30-36`; both are `TimeoutError` with `phase="db"` from `logic.py:189, 201-204` (3.2.8) |
| 5 | The contract defines Q1, N1, T2, T3, A1 with their models, so no contract change | Partly | All five models exist. N1 has no response model or status; Q1 ordering is not stated; N1 for top-ups and server-side A1 IDs are not described (3.3.9) |
| 6 | No path or prefix served by two services | Partly | No exact path is shared; `/api/status/` is a prefix all four services share, each on one exact path (3.3.3) |
| 7 | `001_core.sql` is the only migration; no notifications table | Holds | `services/wallet_services/migrations/` holds one file (3.4.1) |
| 8 | `transactions` cannot store a top-up without a schema change | Does not hold | `kind` allows `'topup'`, `from_account_id` and `from_balance_after` are nullable, and the check at `001_core.sql:25` is written for top-ups (3.4.2) |
| 9 | `db-init` has no reset code | Holds | 3.5.4 |
| 10 | Services read only the writer password; no reader password setting | Holds for the services | `ServiceSettings` has only `writer_password` (`settings.py:41-47, 85`). `db-init` reads `WALLET_READER_PASSWORD` (`settings.py:25, 74`) |
| 11 | Frontend runs against a mock by default and has no `/api` proxy | Does not hold | Default `npm run dev` is real mode; mocks need `--mode mock` or `VITE_API_MOCK=true` (`main.tsx:28`, `vite.config.ts:9-13`). An `/api` proxy to `http://localhost:8000` with `changeOrigin: false` exists (`vite.proxy.ts:3-10`) |
| 12 | Image workflow has no temporary claims step and runs on push to `main` | Holds | 3.8.1; it also runs on `workflow_dispatch`, only with path filters, and refuses non-`main` refs |
| 13 | Last implementation note is CC-098 | Does not hold | Last is CC-104 (`docs/dev-notes/p4-s3.md:185`) |
| 14 | Locks pin fastapi 0.141.1, pydantic 2.13.5, starlette 1.7.0, asyncpg 0.32.0, uvicorn 0.54.0, httpx2 2.13.1, prometheus-client 0.26.0 | Holds | 3.10.1 (anyio differs between locks, not in the list) |
| 15 | `services/pyproject.toml` is at 0.1.0 | Holds | `services/pyproject.toml:3` |

---

## Other findings

1. **Self-check hard-codes the contract version in two places.** `cli.py:53` fails unless `wallet_contract == "0.3.0"`, and the workflow's jq check repeats it (`.github/workflows/wallet-services-image.yml:206`). `services/pyproject.toml:12` pins `wallet-contract==0.3.0`. A `contract-v0.4.0` means changing all three plus `services/uv.lock`, or the image build fails at self-check.
2. **N1 in a background task inflates T1's latency metric.** See 3.10.2. If T1's `wallet_request_seconds` is used anywhere for measurement, a 2 s N1 timeout shows up in it.
3. **Proxy `Host` header.** `changeOrigin: false` sends `Host: localhost:5173` through the proxy. If the Ingress uses a `host:` rule, the proxy will not match it; if it routes on path only, it works. The target is a constant, not configurable by env.
4. **Unmatched paths are not envelopes.** `{"detail":"Not Found"}` (3.2.10). With one Ingress in front, a misrouted request reaches a service and returns this; the UI shows it as an unknown outcome.
5. **"Notification DB" versus D114.** `SCREENS.md:29-30` says N2 and N3 read from a "Notification DB"; D114 says the Notification Service uses `wallet_writer` (so `wallet_rw` and the `wallet` database). Nothing in this repository says where the notifications table lives, or whether the Notification Service connects to a primary only.
6. **No indexes beyond primary keys.** Q3, Q5, Q6, Q7 and N2 filter on account and time; the P4-S3 brief (line 289) defers history indexes to the Query Service migration. Q1's `ORDER BY created_at, id` has no index either (1,000 rows today).
7. **Kickoff versus README on pre-ping.** `docs/CC_KICKOFF.md:171` allows pre-ping; `contract/README.md:57` and D113 forbid it. The README is the one the services follow.
8. **Reset and the FK.** Every `transactions` row references accounts, and no role has DELETE. A reset that removes transactions or A1-created accounts needs the owner or superuser, and must delete transactions before accounts.
9. **Q1 and reseeds.** The UI never passes a Q1 cursor and lists the first 50 by whatever order the service uses. Accounts 1 to 5 carry the demo names and the earliest `created_at`, so `created_at, id` order puts them first.
10. **The dev env file has only passwords.** `~/.fyp-wallet-dev.env` has four password keys and no `WALLET_INIT_HOST`/`PORT` or `WALLET_POOL_HOST`/`PORT`; those come from somewhere else when database tests run.
11. **Node on PATH.** Node 25.2.1 is first on the Git Bash PATH, outside `engines` (`>=24.15.0 <25`) with `engine-strict=true`; `npm` commands outside an fnm shell would refuse to install.
12. **Local-only tags.** `checkpoint-a`, `checkpoint-b`, `checkpoint-c` exist only locally.
13. **`IMPLEMENTATION_NOTES.md` current state** still reads P4-S3; step 6 will need a new phase file (for example `docs/dev-notes/p4-s6.md`) and an index row, numbering from CC-105.
14. **`asyncpg` `max_inactive_connection_lifetime`** stays 300 s by ruling CC-100. A reader pool built the same way would inherit it unless the brief says otherwise.

---

## Questions before the brief is written

1. Does N1 fire for top-ups as well as transfers? The contract and kickoff only speak of transfers.
2. Where does the notifications table live: in `wallet` through `wallet_rw` (D114), or a separate "Notification DB" (`SCREENS.md:29-30`)? Does the Notification Service S1 report the primary?
3. What does N1 return (status and body), and is a repeat N1 with the same `transaction_id` idempotent (a unique key on `transaction_id`)?
4. Should the Query Service's primary guard answer 503 `DB_UNAVAILABLE`, or is a new error code (a contract release and a frontend change) wanted?
5. Should the T1 request duration metric exclude the background N1 call, given finding 2?
6. What does the reset mode do with non-seed rows: delete all `transactions`, notifications and A1-created accounts, or only restore seed balances? Which role runs it?
7. How does `db-init` reach the replicas to wait for replay: new settings for replica addresses, or a query on the primary's `pg_stat_replication`? Which settings names?
8. What are the Ingress address and host for the Vite proxy, and should the target become an env variable? Should `changeOrigin` change to true?
9. Is `wallet_contract` going to 0.4.0 (Q1 ordering text, N1 response, any new code)? If so, the self-check pin in `cli.py:53` and the workflow line 206 move with it.
10. Should step 6 bump `services/pyproject.toml` from 0.1.0, or keep `0.1.0-<sha7>` tags?
