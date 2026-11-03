# P4-S3 checkpoint: Phase C (stop 2)

2026-11-04. Brief: `docs/briefs/CC_Brief_P4_S3_Backend.md`. Tag `p4-s3-c-services` (annotated) on the commit that adds this report. Nothing has been pushed.

## 1. Summary

The Account Service (A2, `/api/status/account`, `/healthz`, `/metrics`) and the Transaction Service (T1, `/api/status/transaction`, `/healthz`, `/metrics`) run on Windows against the dev cluster through PgBouncer. A `curl` transfer between two seed accounts returned 201, and a separate `wallet_owner` connection through HAProxy showed the row and both balances. 147 unit tests and 13 database tests pass. One brief check passes only in a bounded form: the deadlock test sends 100 transfers with at most 10 in flight, because 100 at once trip the fixed 2 s timeouts over the port-forward (Section 6, item 1).

## 2. Environment

| Item | Value |
|---|---|
| OS, shell | Windows 11 Pro 10.0.26200, Git Bash |
| Python, uv | CPython 3.13.9 (AMD64), uv 0.12.19 |
| Packages | asyncpg 0.32.0, fastapi 0.141.1, pydantic 2.13.5, starlette 1.7.0, uvicorn 0.54.0, httpx2 2.13.1, prometheus-client 0.26.0, wallet-contract 0.3.0, pytest 9.1.1, pytest-asyncio 1.4.1.post1 |
| Event loop | `ProactorEventLoop` (database tests, and uvicorn's `loop="asyncio"` factory on Windows, `uvicorn/loops/asyncio.py`) |
| Database | PostgreSQL 17.11 primary through HAProxy `localhost:5000`; services through PgBouncer `localhost:6432` (`wallet_rw`) |

## 3. What was done

| Item | Commit |
|---|---|
| C1 Shared pieces: pool, error mapping, envelopes, request context middleware, S1, `/healthz`, `/metrics`, HTTP client | `179d64f` p4-s3/9 |
| C2 Account Service, A2 | `6fdab8d` p4-s3/10 |
| C3 Transaction Service, T1, and the `account` and `transaction` commands; C4 unit tests | `bd006d8` p4-s3/11 |
| C5 Database tests | `3db94ff` p4-s3/12 |
| Stop 2 report and tag | this commit, p4-s3/13 |

`settings.py`, `context.py` (IDs), `events.py` and the dropped-events counter were built in Phase B (CC-088); C1 extended `context.py` with the middleware and `metrics.py` with the other four metrics.

## 4. Evidence

**Unit tests (C4).** Each new test file failed first on import (`ModuleNotFoundError: No module named 'wallet_services.db'`, `... 'wallet_services.account.app'`, `... 'wallet_services.errors'`), then passed. The CLI service-command tests failed 4 of 4 before `_serve` existed. Final run:

```
$ uv run pytest -q tests/unit
147 passed in 4.44s
```

Coverage of C4: the error mapping for every row of C1, item 5, including failures raised by `commit()` (`test_db_errors.py`, `test_run_transfer.py`); the existence check with `httpx2.MockTransport` for 404 on either side, 503, read and connect timeouts, connection errors, a bad body, both calls in flight at once (two 1.5 s fakes finish under 2.5 s), and both IDs forwarded (`test_existence_check.py`); lock order for both argument orders, IDs differing in the last byte, and PostgreSQL byte order (`test_transfer_logic.py`); idempotency comparison with `"250.5"` and `"250.50"` and omitted versus null `reference` (`test_transfer_logic.py`); `emit()` on an invalid type (`test_events.py`, Phase B); `X-Run-Id` malformed and valid, `X-Request-Id` echoed, a fresh canonical UUIDv4 without one, the 500 envelope from the middleware (`test_apps.py`); S1 in its three states (`test_apps.py`); `self-check`, SCRAM, settings (Phase B); `CURRENCY_MISMATCH` (`test_run_transfer.py`).

Mutation checks on `transaction/logic.py`, each restored afterwards:

```
commit failure classified as 503        -> 3 failed, 140 passed
locks taken in request order            -> 1 failed, 142 passed
currency check removed                  -> 1 failed, 142 passed
```

Pool settings are read back from the pool object (`test_pool.py`): user `wallet_writer`, database `wallet_rw`, `timeout` 2, `statement_cache_size` 0, no `command_timeout`, no `server_settings`, `min_size` 0, `max_size` 10, `reset` is the no-op. A pool pointed at a closed port starts in under 1 s with size 0, and an acquire fails and maps to `DB_UNAVAILABLE`.

The client settings are read back too: `Timeout(2.0)`, `trust_env` false, transport pool `_retries == 0`.

**Database tests (C5).**

```
$ source ~/.fyp-wallet-dev.env && WALLET_DB_TESTS=1 ... uv run pytest -q
160 passed in 83.43s (0:01:23)
```

That run is 147 unit tests, the 6 Phase B database tests and the 7 in `tests/db/test_services.py`, which start both services as uvicorn subprocesses on 8011 and 8012:

1. Transfer between seed accounts 10 and 11: 201; both balances moved by 12.34; one row; `from_balance_after` matches the sender's balance.
2. Same request with `"1.50"` for `"1.5"`: 200 with an identical body; a different amount: 409 `IDEMPOTENCY_CONFLICT`; still one row.
3. Amount above the balance: 422 `INSUFFICIENT_FUNDS`; both balances and the transaction count unchanged.
4. Deadlock test: 100 transfers of RM 1.00 between seed accounts 20 and 21, alternating direction, at most 10 in flight: 100 × 201, balances back where they started, no `40P01`.
5. 10 concurrent requests with one ID: one 201, nine 200, one distinct body, one row.
6. 200 sequential A2 calls through the pool under transaction pooling: 200 × 200, no "prepared statement" error in the log.
7. S1 on both services: `db_reachable` true, `db_role` `primary`.

The first run of item 4 sent all 100 at once and failed with `{201: 26, 503: 74}`. The service event logs from a rerun showed why:

```
account.log      10 db.failed       DB_UNAVAILABLE  TimeoutError  route a2
transaction.log  81 upstream.failed reason timeout  ReadTimeout
                 42 transfer.failed UPSTREAM_UNAVAILABLE  existence_check
                 32 transfer.failed DB_UNAVAILABLE  db  TimeoutError
```

No failure was a deadlock. With the bounded test and locks taken in request order (a deliberate mutation, restored), the same test failed with `{201: 9, 500: 67, 503: 24}`: 67 `DeadlockDetectedError` (`40P01`) and 24 `QueryCanceledError` (`57014`). The bounded test therefore still proves D119.

**C5.7: `curl` through both services on Windows (8001, 8002).**

```
REQUEST: POST http://localhost:8002/api/transfers  X-Request-Id: 70091235-95e3-407c-a586-03df498f3be0
{"id":"d5f2771c-4f4e-4903-aad9-1242ced53c9d","from_account_id":"87c53b37-3a39-5838-b2ef-9d24acf08c77","to_account_id":"8f6f49e3-fddf-5e4d-8d22-ffe63a05f32e","amount":"25.00","reference":"C5.7 curl"}
HTTP/1.1 201 Created
{"id":"d5f2771c-4f4e-4903-aad9-1242ced53c9d","from_account_id":"87c53b37-3a39-5838-b2ef-9d24acf08c77","to_account_id":"8f6f49e3-fddf-5e4d-8d22-ffe63a05f32e","amount":"25.0000","reference":"C5.7 curl","from_balance_after":"9975.0000","updated_at":"2026-11-03T16:54:41.341232Z","created_at":"2026-11-03T16:54:41.341232Z"}
ROW (wallet_owner via HAProxy, pg_is_in_recovery False):
{kind: transfer, amount: 25.0000, currency: MYR, reference: C5.7 curl, from_balance_after: 9975.0000, to_balance_after: 10025.0000, created_at: 2026-11-03 16:54:41.341232+00:00}
Seed account 0006  9975.0000   updated_at 2026-11-03 16:54:41.341232+00:00
Seed account 0007  10025.0000  updated_at 2026-11-03 16:54:41.341232+00:00
S1: {"service":"account","db_reachable":true,"db_role":"primary","latency_ms":48,...}
    {"service":"transaction","db_reachable":true,"db_role":"primary","latency_ms":45,...}
```

The accounts are seed accounts 6 and 7. The response's `updated_at` equals `created_at`, both from the transaction's `now()`.

## 5. Choices made

1. Middleware, error mapping extras, upstream reasons, which 4xx emit `transfer.rejected`, docs routes off (CC-090).
2. `TransferCreate` does not reject equal IDs, so equal IDs return `SAME_ACCOUNT` as the brief intends; the comparison helper is local because the contract has none (CC-092).
3. Test seed accounts: 6 and 7 for the `curl`, 10 to 11, 20 to 21, 30 to 31 and 40 to 44 in the tests. The demo accounts 1 to 5 and account 1000 are not touched.
4. Service tests start the services as subprocesses and wait for `/healthz` before starting. The wait loop is in the test harness only; no service code retries.

## 6. Deviations

1. **C5, item 4 runs bounded (write path, pooling).** All 100 at once over the port-forward returned 74 × 503 from the fixed 2 s timeouts, not from deadlocks. The test now keeps 10 in flight, alternating directions, and a mutation proves it still catches request-order locking. The brief's literal form would need either larger pools or longer timeouts, and both are fixed by the register. Flagged as CC-091.
2. **Pool defaults not named in the brief (pooling).** `max_inactive_connection_lifetime=300` and `max_queries=50000` are asyncpg defaults. They close connections but never refill or retry. The first request after 5 idle minutes pays a fresh connect. Flagged as CC-091 for a decision.

## 7. Questions for Claude

1. CC-091: set `max_inactive_connection_lifetime=0` so a quiet spell never makes the next measured request pay a connect, or keep the default and state it in the methodology?
2. The 100-at-once result shows each pool of 10 shedding within about 2 s under a burst far above its size. Is that the behaviour step 5 should expect at 35 transfers a second, or should step 4 size the pools from a measurement in the cluster rather than on the laptop?
3. The response `date` header (16:54:40) was about a second behind the database's `now()` (16:54:41.34). The machine clock and the cluster clock differ. Timestamps in responses come from the database, but event `emitted_at` comes from the service host. Does step 5 need the clocks synchronised before events are joined to acknowledgement records?

## 8. Notes entries

CC-090 to CC-092 in `docs/dev-notes/p4-s3.md`.
