# P4-S3 checkpoint: Phases A and B (stop 1)

2026-11-04. Brief: `docs/briefs/CC_Brief_P4_S3_Backend.md`. Tag `p4-s3-b-db` (annotated) on the commit that adds this report. Nothing has been pushed.

## 1. Summary

Phase A committed the brief and the context pass, released `wallet-contract` 0.3.0 with the seed module (tag `contract-v0.3.0`, annotated, not pushed), and created the `services/` uv project with its pins and `self-check`. Phase B added migration `001_core.sql`, the SCRAM verifier and `db-init`. Against the dev cluster, `db-init` ran, a second run changed nothing, `wallet_writer` and `wallet_reader` logged in through PgBouncer, and the seed is in place. Every check in Phases A and B passed.

## 2. Environment

| Item | Value |
|---|---|
| OS, shell | Windows 11 Pro 10.0.26200, Git Bash |
| Python | CPython 3.13.9 (`C:\Users\shawn\AppData\Local\Programs\Python\Python313\python.exe`), AMD64 |
| uv | 0.12.19 |
| Packages (services env) | asyncpg 0.32.0, fastapi 0.141.1, pydantic 2.13.5, starlette 1.7.0, uvicorn 0.54.0, httpx2 2.13.1, prometheus-client 0.26.0, wallet-contract 0.3.0, pytest 9.1.1, pytest-asyncio 1.4.1.post1 |
| Event loop (database tests) | `ProactorEventLoop` |
| PostgreSQL | 17.11 (Debian 17.11-1.pgdg13+2), primary through `localhost:5000` (HAProxy port-forward); PgBouncer through `localhost:6432` |
| Docker | client and server 29.1.3, linux/amd64 server, storage driver `overlayfs`, `driver-type: io.containerd.snapshotter.v1` (containerd image store on); buildx v0.30.1-desktop.1, builders `default` and `desktop-linux` running BuildKit v0.26.2 with `linux/amd64` and `linux/arm64` |
| Node | v24.21.0 (for `npm run gen:api` only) |

## 3. What was done

| Item | Commit |
|---|---|
| A1 Hygiene: brief, context pass, notes file, index row, root `CLAUDE.md` layout | `64ec3dc` p4-s3/1 |
| A2 Tool check (no change) | none; results in Section 4 |
| A3 Contract 0.3.0, tag `contract-v0.3.0` | `ddea252` p4-s3/2 |
| A4 Services skeleton, pins, `self-check`, step 6 stubs | `a950110` p4-s3/3 |
| B1 Migration `001_core.sql` | `b4c41a5` p4-s3/4 |
| B3 SCRAM verifier | `a5dc8eb` p4-s3/5 |
| B2 `db-init` (with settings, context, `emit()`, dropped-events counter) | `bc31d8b` p4-s3/6 |
| B4 Database tests | `70d3ea5` p4-s3/7 |
| Stop 1 report and tag | this commit, p4-s3/8 |

B3 was committed before B2 because `db-init` imports it.

## 4. Evidence

**A2.** The first attempt (2026-11-03) found the Docker daemon down, both ports closed and no env file, so I stopped. After the user finished Section 4a, the rerun showed:

```
client 29.1.3 server 29.1.3 linux/amd64
 Storage Driver: overlayfs
  driver-type: io.containerd.snapshotter.v1
default / desktop-linux   running   v0.26.2   linux/amd64 (+4), linux/arm64, ...
5000 open
6432 open
env file exists
WALLET_SUPERUSER_PASSWORD 1 / WALLET_OWNER_PASSWORD 1 / WALLET_WRITER_PASSWORD 1 / WALLET_READER_PASSWORD 1
```

**A3.**

```
$ uv run pytest tests/test_seed.py -q           # before seed.py
E   ModuleNotFoundError: No module named 'wallet_contract.seed'
$ uv run pytest tests/test_seed.py -q           # after
16 passed
$ uv lock
Updated wallet-contract v0.2.0 -> v0.3.0
$ uv run python scripts/export_openapi.py && npm run gen:api && git status --short contract/openapi.json frontend/src/api/schema.d.ts
(no output: both byte-identical)
$ uv run pytest -q                              # contract/
195 passed in 2.45s                             # 179 before this step
$ git cat-file -t contract-v0.3.0 ; git rev-parse contract-v0.3.0 contract-v0.3.0^{}
tag
602fe54e23acc01aab65711d68d1c5b33bb94995
ddea2526009c4faa9013d4bdb8ff54915666bb8f
```

The namespace derivation, quoted from `contract/wallet_contract/seed.py`: `uuid5(NAMESPACE_URL, "https://github.com/Ywintersss/fyp-predictive-failover-wallet-app/seed-accounts") = 7dbe97d1-57c8-55e2-9c54-88cea002304b`. The tests pin the four IDs from the brief for n = 1, 2, 5 and 1000.

**A4 and B1.** `uv build --wheel` lists `wallet_services/__init__.py`, `wallet_services/cli.py` and `wallet_services/migrations/001_core.sql`. After B1:

```
$ uv run wallet-services self-check
{"failed": [], "machine": "AMD64", "migrations": ["001_core.sql"], "ok": true, "python": "3.13.9", "uvloop_importable": false, "wallet_contract": "0.3.0"}
```

Before B1, the same command exited 1 with `"failed": ["migrations"]`. `uvloop`, `httptools`, `websockets` and `watchfiles` are absent from `services/uv.lock`.

**B2 and B4.** RED first: before `db-init` existed, `test_second_run_changes_nothing` failed with exit code 2 (usage). Then:

```
$ source ~/.fyp-wallet-dev.env && WALLET_DB_TESTS=1 ... uv run pytest -q -s tests/db
event loop: ProactorEventLoop
6 passed in 29.57s
$ uv run wallet-services db-init      # a later, manual run
{"event_type":"init.completed", ..., "service":"db-init","attrs":{"roles_created":0,"passwords_set":0,"settings_changed":0,"database_created":0,"database_fixes":0,"migrations_applied":0,"accounts_inserted":0}}
exit=0
```

State read back as `postgres` afterwards:

```
server 17.11 (Debian 17.11-1.pgdg13+2) recovery False
schema_migrations: {version 1, name core, applied_at 2026-11-03 16:08:26.163903+00}
accounts: n 1000, first created_at 2026-01-01 00:00:01+00, total 10000000.0000
wallet datacl: {=T/wallet_owner,wallet_owner=CTc/wallet_owner,wallet_writer=c/wallet_owner,wallet_reader=c/wallet_owner}
rolpassword prefix: SCRAM-SHA-256$ for wallet_owner, wallet_reader, wallet_writer
pg_db_role_setting: wallet_writer {statement_timeout=3s}, wallet_reader {statement_timeout=3s}
relacl accounts, transactions: {wallet_owner=arwdDxtm/wallet_owner,wallet_writer=arw/wallet_owner,wallet_reader=r/wallet_owner}
relacl schema_migrations: NULL (owner only)
```

The B4 tests cover: idempotence (snapshot equal and all counts zero on the second run); `wallet_writer` on `wallet_rw` through PgBouncer gets `statement_timeout` `3s` and `pg_is_in_recovery()` false; `wallet_reader` on `wallet_ro` gets `3s` and true; the seed (1,000 seed IDs present, the five demo names first by `created_at, id`, account 6 is `Seed account 0006`, account 1000 at `10000.0000`). PgBouncer accepted every startup parameter `asyncpg` sends, so no `ignore_startup_parameters` or `server_settings` change is needed.

**Suites at this commit.** Services: `52 passed, 6 skipped` (the 6 database tests skip without `WALLET_DB_TESTS=1`). Contract: `195 passed`.

## 5. Choices made

1. A uv constraint `starlette==1.7.0` in `services/`, so the services use the same Starlette as `contract/uv.lock` (CC-086). Without it the lock picked 1.10.0.
2. The README's install example now names `contract-v0.3.0` (CC-079).
3. `init.completed` has a seventh count, `database_fixes`, for owner and ACL corrections (CC-088).
4. SCRAM refuses passwords that are not printable ASCII instead of implementing SASLprep (CC-087).
5. `init.failed` carries step, exception class and SQLSTATE only (CC-088).
6. Settings, context, `emit()` and the dropped-events counter were built in Phase B because `db-init` emits events (CC-088). They are reused in Phase C.
7. The wheel-contents check from A4 ran in B1, once a SQL file existed.
8. Test command split: unit tests run by default; database tests need `WALLET_DB_TESTS=1` (a `conftest.py` hook skips them otherwise), matching the `db` marker that CI will exclude.

## 6. Deviations

1. **B4, item 3:** the seed-balance check reads account 1000, not account 1, so it stays true after the Phase C transfer tests move account 1 (CC-089). Account 1's existence and name are still checked. Does not touch timeouts, retries, pooling or the write path.
2. **The first `db-init` run's counts were not recorded.** The idempotence test keeps only the second run's event. Whether the roles existed before this step is therefore not shown. `schema_migrations` dates the migration to that run. Proving the from-scratch path needs an empty database, which would mean dropping `wallet` and the three roles. I did not do that, because it is destructive (see question 1).

Nothing in Phases A and B touches timeouts, retries or pooling beyond what the brief fixes: `db-init` connects with `timeout=2` and `statement_cache_size=0`, and the 3 s statement timeout is set only on the roles.

## 7. Questions for Claude

1. Should the from-scratch `db-init` path be proven on an empty cluster (a rebuild, or dropping `wallet` and the three roles) before step 4? The idempotent path is proven; the create path ran once but its counts were not captured.
2. `contract-v0.3.0` and `p4-s3-b-db` are local only. Push `contract-v0.3.0` now, or with everything else in D5 as the brief says?

## 8. Notes entries

CC-078 to CC-089 in `docs/dev-notes/p4-s3.md`.
