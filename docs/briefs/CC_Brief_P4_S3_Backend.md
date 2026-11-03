# Claude Code brief: services phase step 3, thin backend

Version 1.0, 3 November 2026, written in Chat 17. Application repository `Ywintersss/fyp-predictive-failover-wallet-app`, at `D:\Projects\FYP\fyp-predictive-failover-wallet-app`, Claude Code native on Windows through Git Bash.

Read with: the root `CLAUDE.md`, `contract/CLAUDE.md`, and the context pass `docs/checkpoints/p4-s3-context.md` (HEAD `3533a65`). Where this brief and the context pass disagree about what is in the repository, the context pass is right and you say so in your report. Where they disagree about what to build, this brief is right.

This brief supersedes `docs/CC_KICKOFF.md` Section 10, items 1 and 2, for step 3: real services and database code are now in scope. Everything else in the kickoff still applies.

---

## 1. What and why

### 1.1 What step 3 builds

1. `wallet-contract` 0.3.0: a new module `wallet_contract/seed.py` for the seed account IDs, and the README's pre-ping line corrected. Tagged `contract-v0.3.0`.
2. A new uv project, `services/`, that depends on `../contract` through an editable path dependency.
3. Numbered SQL migrations and the `db-init` command: create the database and the three roles, set their passwords, apply migrations as `wallet_owner`, record them in `schema_migrations`, and seed 1,000 accounts. A second run changes nothing.
4. The Account Service, serving A2 (`GET /api/accounts/{account_id}`), its own S1 path, `/healthz` and `/metrics`.
5. The Transaction Service, serving T1 (`POST /api/transfers`), its own S1 path, `/healthz` and `/metrics`. T1 checks both accounts through the Account Service, then runs the transfer as one database transaction.
6. One Dockerfile for `linux/amd64` and `linux/arm64`. Its entrypoint takes a command that picks `account`, `transaction`, `db-init` or `self-check`.
7. The repository's first GitHub Actions workflow. It checks that `contract/` matches its latest tag, runs the contract tests and the services' unit tests, builds the image for both platforms and pushes it to `public.ecr.aws/i6w7o2q3/fyp/wallet-services`.

### 1.2 Why it matters

This software sits on the measured path of the experiment. The Load Generator (step 5) sends transfers to the Transaction Service, which calls the Account Service and then writes through PgBouncer and HAProxy to the Patroni primary. Recovery time and the disruption window are read from what the Load Generator sees. Anything in this code that hides a failure, such as a retry, an unbounded queue or a silent reconnect, moves those numbers for reasons that have nothing to do with failover. Most of the hard rules below exist for that reason.

Step 3 is also the first time anything logs in through PgBouncer with real database roles, so it is the first full proof of the routing layer built in step 1.

### 1.3 Out of scope

1. Anything that touches the kind cluster: no `kubectl`, no `helm`, no `kind`. The user runs the port-forwards and supplies the credentials (Section 4a).
2. The `wallet` Helm chart (step 4) and the Load Generator (step 5).
3. The Query Service, the Notification Service, the N1 call to it, the reset mode of `db-init`, and the Vite proxy (all step 6).
4. T2 (top-ups), T3 (get transaction) and A1 (open account). They arrive in step 6 with the rest of the API.
5. Any change to `contract/` after the `contract-v0.3.0` tag. If one looks necessary, stop and ask.
6. The frontend.

---

## 2. Hard rules

1. **No cluster access.** Never run `kubectl`, `helm` or `kind`. Database access during development goes only through the ports the user forwards (Section 4a).
2. **No retries anywhere.** No retry on a database call, an HTTP call or a pool acquire. No retry library, wrapper or middleware. `httpx2` transports are created with `retries=0` written out, even though it is the default.
3. **No pre-ping and no background reconnects.** `asyncpg` pools use `min_size=0`, so the pool never refills itself in the background. A dead connection fails the request that uses it.
4. **Every timeout is set explicitly.** The library defaults are wrong for this project:

   | Timeout | Value | How | Library default |
   |---|---|---|---|
   | Database connect | 2 s | `timeout=2` on `create_pool` and `connect` | 60 s |
   | Pool acquire | 2 s | `pool.acquire(timeout=2)` | waits forever |
   | Statement | 3 s | `ALTER ROLE ... SET statement_timeout` by `db-init`, never a connection parameter | none |
   | Service to service | 2 s | `httpx2.Timeout(2.0)` on the client | 5 s |

   Do not set `asyncpg`'s `command_timeout`. The role setting is the only statement timeout.
5. **Services never run DDL.** Only `db-init` creates or alters anything.
6. **Money is `Decimal` in Python and `NUMERIC(19,4)` in the database.** Never `float`. Use the contract's money types for everything that crosses HTTP.
7. **Exact pins, and a "Dependency added" notes entry before each new dependency** (root `CLAUDE.md` rule 6).
8. **Python 3.13 only:** `requires-python = "==3.13.*"` and a `.python-version` in `services/`, and a Python 3.13 base image (D155).
9. **No `uvloop`.** Depend on plain `uvicorn`, never `uvicorn[standard]`. Start it with `loop="asyncio"`, `http="h11"`, one worker and the access log off.
10. **Event emission never fails a request.** All events go through one `emit()` helper (Section 5, item C2).
11. **Headers are read only through the contract helpers:** `run_id_from_header` and `request_id_from_header`.
12. **Secrets never leave memory.** Passwords come from environment variables only. Never write one to a file, a log line, an event, a test fixture, a commit or the notes. Never print a DSN that contains one. When a command needs the dev credentials, source the env file inside that same command and never `cat` or `echo` it.
13. **`contract/` is frozen after `contract-v0.3.0`.** Never move or delete a tag.
14. **Git:** add named paths only, never `git add .` or `git add -A`. One commit per numbered item, written `p4-s3/N: <what>`. Annotated tags. Do not push unless the user has said so in the chat for that phase.
15. **Spec files are read-only:** `DESIGN.md`, `SCREENS.md` and every file in `docs/briefs/`.
16. **Deviation flag.** Anything that touches timeouts, retries, pooling or the write path and is not written in this brief is a deviation candidate: stop, or flag it in the checkpoint report (root `CLAUDE.md` rule 8).
17. **Docs prose has no em dashes and no filler** (root `CLAUDE.md` rule 9).

---

## 3. Register values

The decision register lives outside this repository. These are the values that bind step 3. "Settled 3 Nov" means the user settled it in Chat 17 and its register entry is still to be written; treat it as locked.

### 3.1 From the register

| ID | Value |
|---|---|
| D3 | A transfer is one database transaction on the primary: deduct, credit and record. The Account Service call before it is a read-only existence check. |
| D22 | Database connect timeout 2 s. No retries on the write path. |
| D23 | The client chooses the transfer ID. Same ID and same payload: 200 with the original result and no write. Same ID and different payload: 409. "Same payload" compares validated values, so `"250.5"` equals `"250.50"`. The wire field is `id` (context pass, conflict 1). |
| D26 | A rejected transfer returns 422 and writes nothing. Every `transactions` row is money that moved. No `pending` or `failed` status. |
| D105 | Services reach PostgreSQL only through PgBouncer. Database `wallet_rw` for writes, `wallet_ro` for reads, both mapped to the PostgreSQL database `wallet`. |
| D106 | PgBouncer's `query_wait_timeout` is 2 s. The pool acquire timeout above mirrors it one layer up. |
| D113 | `asyncpg`, hand-written SQL, no ORM, no pre-ping. PgBouncer in transaction mode. 3 s `statement_timeout` on the writer and reader roles. |
| D114 | Roles: `wallet_owner` owns the tables and is used only by `db-init`. `wallet_writer` is used by the Account, Transaction and Notification services. `wallet_reader` is used by the Query Service and has `SELECT` only. |
| D115 | `db-init` connects as the superuser through HAProxy's write port, creates the database `wallet` and the three roles if missing, sets their passwords, applies numbered SQL files as `wallet_owner`, and records each in `schema_migrations`. The SQL ships in the image. |
| D116 | 1,000 seed accounts at RM 10,000.00 each. |
| D117 | Seed account *n* has a UUIDv5 ID from a fixed namespace and the name `acct-0001` to `acct-1000`. The first few have readable owner names. The Load Generator computes the same IDs, so they live in the contract (3.2, item 6). |
| D119 | A transfer locks its two account rows lower UUID first. |
| D121 | One image, `fyp/wallet-services`, for both platforms. A command picks the service or `db-init`. |
| D123 | `statement_cache_size=0` on every pool and connection. |
| D124, D156 | CI pushes through the role `fyp-github-ci-ecr-public` (account `149536466796`, ECR Public in `us-east-1`) by GitHub OIDC. The role trusts this repository's `main` branch. |
| D127, D144 | Secret `wallet/wallet-db-credentials` holds `owner-password`, `writer-password`, `reader-password` and `superuser-password`. The superuser is `postgres`. |
| D136 | During development the services run on Windows with `uv run`, against PgBouncer and HAProxy through port-forwards the user starts in WSL. Images reach the cluster only from CI. |
| D149, D150 | Events are `EventEnvelope` lines on stdout. `X-Run-Id` and `X-Request-Id` are read through the helpers, stamped on events, forwarded on onward calls, and the request ID is echoed in `ErrorEnvelope.request_id`. Every request ID is a canonical hyphenated UUID. |
| D151 | Contract tags are annotated, never moved. A new public module is a minor bump. `FastAPI(version=...)` in `app.py` stays as it is. |
| D153 | `fastapi==0.141.1` and `pydantic==2.13.5`, the same in every consumer. |
| D154 | Notes in `docs/dev-notes/p4-s3.md`, listed in `docs/dev-notes/IMPLEMENTATION_NOTES.md`. Briefs in `docs/briefs/`, reports in `docs/checkpoints/`. |
| D155 | Every consumer pins Python 3.13 itself. |

### 3.2 Settled 3 Nov 2026 (register entries pending)

1. **Layout.** `services/` is its own uv project. `[tool.uv.sources] wallet-contract = { path = "../contract", editable = true }`. The image installs it non-editable (`uv sync --frozen --no-dev --no-editable`). Claude tested both in a sandbox: the editable install points at `../contract`, and the non-editable install still imports after `../contract` is removed.
2. **Contract guard in CI.** The image build fails if `contract/` at HEAD differs from the nearest `contract-v*` tag. The checkout uses `fetch-depth: 0`. Section 5, item D3 has the script, which Claude tested against a scratch repository.
3. **No `uvloop`** (rule 9).
4. **Existence check.** T1 calls A2 for both accounts concurrently, each with the 2 s timeout and no retry, forwarding `X-Run-Id` and `X-Request-Id`. After both finish: if either returned 404, the answer is 404 `ACCOUNT_NOT_FOUND`. Otherwise, if either timed out, failed to connect or returned anything but 200, the answer is 503 `UPSTREAM_UNAVAILABLE`.
5. **N1 is deferred to step 6.** T1 makes no notification call in step 3.
6. **Contract 0.3.0.** `wallet_contract/seed.py` holds `SEED_ACCOUNT_NAMESPACE`, `SEED_ACCOUNT_COUNT = 1000`, `seed_account_name(n)` and `seed_account_id(n)`. The README's pre-ping line is corrected to match D113.
7. **Passwords.** `db-init` makes each role's password match the Secret on every run, so a regenerated Secret heals at the next run. It writes only when the stored verifier does not match (Section 5, item B2).
8. **Events.** One `emit()` helper wraps envelope building and writing in `try/except`. On failure it writes one plain line to stderr and increments `wallet_events_dropped_total`. The image sets `PYTHONUNBUFFERED=1`.
9. **Image tag** `<services version>-<sha7>`, for example `0.1.0-abc1234`. CI runs the contract tests and the services' unit tests before building. Database tests run only in the dev loop.
10. **Libraries.** `uvicorn` with one worker, `prometheus-client`, and `httpx2` as the HTTP client.
11. **Demo accounts first.** Accounts 1 to 5 carry the five names from the frontend mock and the earliest `created_at`. The Query Service (step 6) will order Q1 by `created_at, id`.
12. **Thin scope:** T1, A2 and S1 only.
13. **Pool acquire timeout 2 s** (rule 4).

### 3.3 Chosen in this brief (flag in the report if you disagree)

These follow from the values above. Claude proposed them while writing the brief, and the user has not discussed them one by one.

1. **`min_size=0` and a no-op pool reset.** `asyncpg` 0.32 defaults to `min_size=10`, which opens ten connections at start-up (so a service cannot start while the database is down) and refills closed connections in the background. On every release it also sends `SELECT pg_advisory_unlock_all(); CLOSE ALL; UNLISTEN *; RESET ALL;`, which through PgBouncer in transaction mode is a second server round trip per request for session state the services never set. Pass `reset=` an async function that does nothing, with a comment saying why.
2. **A failure during COMMIT returns 500 `INTERNAL_ERROR`, not 503.** If the connection breaks after COMMIT was sent, the transfer may have committed. 503 `DB_UNAVAILABLE` tells the wallet "No money moved" (SCREENS 2.2), which could be false. The wallet treats 500 as "unknown" and offers Check status. Every failure before COMMIT is sent keeps 503 `DB_UNAVAILABLE`.
3. **No events for successful requests.** Events explain failures. At 35 transfers a second, a line per success would fill the kubelet's 10 MiB log rotation within about 15 minutes and push out the failure events that matter (D111 limitation).
4. **Client-side SCRAM verifiers.** `db-init` computes the SCRAM-SHA-256 verifier in Python and sends `ALTER ROLE ... PASSWORD 'SCRAM-SHA-256$...'`. The plaintext never reaches the server, so it cannot appear in a server log, including the statement PostgreSQL logs when a statement fails.
5. **The transfer's balance and timestamp are stored on its row,** so an idempotent repeat can return the original result.
6. **Seed timestamps are fixed:** account *n* has `created_at = updated_at = 2026-01-01T00:00:00Z + n seconds`. Every rebuild then seeds an identical state.

---

## 4. How to work

1. **Notes.** Create `docs/dev-notes/p4-s3.md`, starting at CC-078, and add its row to `docs/dev-notes/IMPLEMENTATION_NOTES.md`. Fix that file's stale current-state block in the same commit (context pass, conflict 16). Entries are append-only.
2. **Stops.** Phases B, C and D each end at a stop with a checkpoint report (Section 8). At a stop, wait for the user's go-ahead before the next phase.
3. **When something is unclear, ask.** Do not guess a register value. If a check in this brief cannot run, say so and say why. Do not substitute a weaker check without saying so.
4. **Evidence over assertion.** Every claim in a report names the command that showed it and its output. Name the versions in use whenever you run a check (Python, uv, packages, image digest).
5. **Dev credentials.** The user keeps them in `~/.fyp-wallet-dev.env` (Section 4a). Any command that needs them starts with `source ~/.fyp-wallet-dev.env &&`. Never print the file or its values.

### 4a. Before Phase A (the user does these)

1. Start Docker Desktop. If the kind cluster is not up, rebuild it in WSL with `infra/scripts/bootstrap-local.sh`.
2. In WSL, start two port-forwards and leave them running:

   ```bash
   kubectl -n data port-forward svc/haproxy 5000:5000
   kubectl -n data port-forward svc/pgbouncer 6432:6432
   ```

   Check from PowerShell: `Test-NetConnection localhost -Port 5000` and `-Port 6432`. A port-forward dies when its pod restarts, and that looks like a database failure (plan, risk 3). Restart the forward before debugging anything.
3. In WSL, write the dev env file onto the Windows side. Run this again after every cluster rebuild, because a rebuild generates new passwords:

   ```bash
   f=/mnt/c/Users/shawn/.fyp-wallet-dev.env
   get() { kubectl -n wallet get secret wallet-db-credentials \
           -o go-template="{{index .data \"$1\" | base64decode}}"; }
   {
     echo "export WALLET_SUPERUSER_PASSWORD='$(get superuser-password)'"
     echo "export WALLET_OWNER_PASSWORD='$(get owner-password)'"
     echo "export WALLET_WRITER_PASSWORD='$(get writer-password)'"
     echo "export WALLET_READER_PASSWORD='$(get reader-password)'"
   } > "$f"
   ```

4. Keep the infrastructure repository's `.github/workflows/pgbouncer-image.yml` at hand. Phase D starts by pasting it to Claude Code as the reference for action SHAs, OIDC login and the per-platform smoke test.

### 4b. Settings

Every setting is an environment variable. The step 4 chart will set the same names.

| Variable | Used by | Dev value | Notes |
|---|---|---|---|
| `WALLET_INIT_HOST`, `WALLET_INIT_PORT` | `db-init` | `localhost`, `5000` | HAProxy's write port. Never PgBouncer: its user list has no superuser or owner. |
| `WALLET_POOL_HOST`, `WALLET_POOL_PORT` | services | `localhost`, `6432` | PgBouncer. |
| `WALLET_SUPERUSER_PASSWORD` | `db-init` | from the env file | User `postgres`. |
| `WALLET_OWNER_PASSWORD`, `WALLET_WRITER_PASSWORD`, `WALLET_READER_PASSWORD` | `db-init`; the writer password also the services | from the env file | |
| `WALLET_ACCOUNT_URL` | Transaction Service | `http://localhost:8001` | Base URL of the Account Service. |
| `WALLET_PORT` | services | `8001` Account, `8002` Transaction | Default `8000` in the image. |

Database names (`wallet`, `wallet_rw`, `wallet_ro`), role names and the superuser name are constants in code, not settings. A missing required variable stops the process at start-up with a message naming the variable and never its value.

---

## 5. Phases

### Phase A: setup and contract 0.3.0 (no stop; reported with Phase B)

**A1. Hygiene commit.** Commit this brief and the context pass. Create the notes file and index row (Section 4, item 1). Update the root `CLAUDE.md` layout line: `services/` exists, and the kickoff's Section 10 items 1 and 2 are superseded by this brief.

**A2. Tool check.** Record, without changing anything: `uv --version`; `uv python find 3.13`; `docker version`; the storage driver and whether the containerd image store is on from `docker info`; `docker buildx ls` with each builder's platforms; whether `localhost:5000` and `localhost:6432` accept TCP connections (a two-line Python socket check); and whether `~/.fyp-wallet-dev.env` exists and defines the four variable names (check the names with `grep -c`, never the values). If anything is missing, stop and tell the user.

**A3. Contract 0.3.0.**

1. Add `contract/wallet_contract/seed.py`, standard library only:

   ```python
   SEED_ACCOUNT_NAMESPACE = uuid.uuid5(
       uuid.NAMESPACE_URL,
       "https://github.com/Ywintersss/fyp-predictive-failover-wallet-app/seed-accounts",
   )  # = 7dbe97d1-57c8-55e2-9c54-88cea002304b
   SEED_ACCOUNT_COUNT = 1000

   def seed_account_name(n: int) -> str: ...  # "acct-0001"; ValueError unless 1 <= n <= 1000
   def seed_account_id(n: int) -> uuid.UUID: ...  # uuid5(SEED_ACCOUNT_NAMESPACE, seed_account_name(n))
   ```

   Reject `bool` and non-`int` input with `TypeError`. Write the namespace's derivation in the module docstring, so the report can quote it.
2. Tests in `contract/tests/test_seed.py` that pin these values, computed by Claude with Python's `uuid` module:

   | n | name | ID |
   |---|---|---|
   | 1 | `acct-0001` | `b26e716d-611b-5249-80e3-ef020da47b16` |
   | 2 | `acct-0002` | `059bc9e8-c628-5df1-86f1-3f25a4f312d0` |
   | 5 | `acct-0005` | `9f4a6d90-8bfb-56f9-8e7e-30570e34e452` |
   | 1000 | `acct-1000` | `584ec786-7bec-5d9a-8f43-9d79694ad5b6` |

   Also test: the namespace constant, 1,000 distinct IDs, every ID is version 5, and 0, 1001, `True` and `"1"` are rejected.
3. In `contract/README.md`, replace the line saying pool pre-ping is allowed with the D113 rule: no pre-ping, a dead connection fails the request that uses it. Mention the `seed` module where the README lists the modules.
4. Version 0.3.0 in `contract/pyproject.toml`, then `uv lock` in `contract/`. Leave `FastAPI(version=...)` alone (D151).
5. Run the export script and `npm run gen:api`. Both `openapi.json` and `frontend/src/api/schema.d.ts` must come out byte-identical. If either changes, stop.
6. Run the full contract test suite and record the count (179 before this step).
7. Commit, then create the annotated tag `contract-v0.3.0`. Push only when the user says so.

**A4. Services skeleton.**

1. Write a "Dependency added" entry for each new pin before adding it. Versions Claude found current on PyPI on 3 Nov 2026: `asyncpg==0.32.0`, `uvicorn==0.54.0`, `prometheus-client==0.26.0`. Use `httpx2==2.13.1` (the contract's test pin) for both the service client and FastAPI's test client, `pytest==9.1.1` (the contract's pin), and `pytest-asyncio` at the newest version that supports pytest 9.1.1 (1.4.1.post1 was current). Declare `fastapi==0.141.1` and `pydantic==2.13.5` directly, because the services import them. If you pick a different version, say why in the entry.
2. Layout:

   ```
   services/
     pyproject.toml          name "wallet-services", version 0.1.0, requires-python "==3.13.*"
     .python-version         3.13
     uv.lock
     wallet_services/
       __init__.py
       cli.py                entry point "wallet-services" (project.scripts)
       settings.py
       db.py                 pool factory, error mapping
       http.py               shared httpx2 client factory
       context.py            request ID and run ID (contextvars), middleware
       errors.py             exception handlers producing ErrorEnvelope
       events.py             emit()
       metrics.py
       account/app.py
       transaction/app.py
       dbinit/__init__.py, roles.py, scram.py, migrate.py, seed.py
       migrations/001_core.sql
     tests/
       unit/ ...
       db/ ...               marked "db", run only when WALLET_DB_TESTS=1
   ```

   The SQL files live inside the package so the wheel carries them into the image. Check this with `uv build` and list the wheel's contents.
3. `wallet-services self-check` prints one JSON line and exits non-zero if any check fails: the Python version starts with `3.13`; `wallet_contract` is 0.3.0; `uvloop` is not importable; the migrations directory holds at least one `NNN_*.sql` file. It also reports the machine architecture. CI runs it on both platforms.
4. `wallet-services query` and `wallet-services notification` exit with code 2 and the message "built in services phase step 6".

### Phase B: schema and `db-init` (stop 1 at the end)

**B1. Migration `001_core.sql`.** Runs as `wallet_owner`. Target schema; propose any change in the report rather than making it silently:

```sql
CREATE TABLE accounts (
  id          uuid PRIMARY KEY,
  owner_name  text NOT NULL CHECK (char_length(owner_name) BETWEEN 1 AND 80),
  currency    char(3) NOT NULL DEFAULT 'MYR',
  balance     numeric(19,4) NOT NULL CHECK (balance >= 0),
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE transactions (
  id                  uuid PRIMARY KEY,
  kind                text NOT NULL CHECK (kind IN ('transfer', 'topup')),
  from_account_id     uuid REFERENCES accounts (id),
  to_account_id       uuid NOT NULL REFERENCES accounts (id),
  amount              numeric(19,4) NOT NULL CHECK (amount > 0),
  currency            char(3) NOT NULL DEFAULT 'MYR',
  reference           text CHECK (reference IS NULL OR char_length(reference) <= 140),
  from_balance_after  numeric(19,4),
  to_balance_after    numeric(19,4) NOT NULL,
  created_at          timestamptz NOT NULL DEFAULT now(),
  CHECK ((kind = 'transfer') = (from_account_id IS NOT NULL)),
  CHECK (from_account_id IS DISTINCT FROM to_account_id)
);

GRANT SELECT, INSERT, UPDATE ON accounts, transactions TO wallet_writer;
GRANT SELECT ON accounts, transactions TO wallet_reader;
```

There is no `DELETE` grant. Owner names are never stored on `transactions` (contract README). Indexes for history queries come with the Query Service in a later migration.

**B2. `db-init`.** One run, in this order. Every step reads the current state first and acts only if it differs, so a second run issues no DDL, no DCL and no row writes.

1. Connect as `postgres` to database `postgres` through `WALLET_INIT_HOST:WALLET_INIT_PORT`, with the 2 s connect timeout and `statement_cache_size=0`. If `pg_is_in_recovery()` is true, stop with an error: the port is not the write port.
2. **Roles.** For each of `wallet_owner`, `wallet_writer` and `wallet_reader`:
   1. If missing, `CREATE ROLE <name> LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE`.
   2. Password: read `rolpassword` from `pg_authid`. If it is a SCRAM verifier, recompute the verifier from the Secret's password with the stored salt and iteration count. If the two match, do nothing. Otherwise generate a fresh 16-byte salt, compute a new verifier with 4096 iterations, and run `ALTER ROLE <name> PASSWORD '<verifier>'`. Before sending, check the verifier against the pattern `^SCRAM-SHA-256\$[0-9]+:[A-Za-z0-9+/=]+\$[A-Za-z0-9+/=]+:[A-Za-z0-9+/=]+$`.
   3. For `wallet_writer` and `wallet_reader`, make sure `statement_timeout` is `3s` in `pg_db_role_setting`, and set it with `ALTER ROLE ... SET statement_timeout = '3s'` only if it is not.
3. **Database.** If `wallet` is missing: `CREATE DATABASE wallet OWNER wallet_owner` (outside any transaction block), then `REVOKE CONNECT ON DATABASE wallet FROM PUBLIC` and `GRANT CONNECT ON DATABASE wallet TO` the three roles. If it exists, check its owner and its ACL, and fix only what differs.
4. **Migrations.** Connect as `wallet_owner` to `wallet` through the same port. Create `schema_migrations (version int PRIMARY KEY, name text NOT NULL, sha256 text NOT NULL, applied_at timestamptz NOT NULL DEFAULT now())` if `to_regclass` says it is missing. Apply each `NNN_name.sql` not yet recorded, in order, each in its own transaction that first takes `pg_advisory_xact_lock` on a fixed key, then runs the file and records it. If a recorded migration's SHA-256 differs from the file on disk, stop with an error: applied migrations are never edited.
5. **Seed.** As `wallet_owner`, in one transaction, insert the accounts from `seed_account_id(n)` for n = 1 to 1000 with `ON CONFLICT (id) DO NOTHING`. Use one statement with arrays and `unnest`, not 1,000 statements. Values:

   | n | `owner_name` |
   |---|---|
   | 1 | Aisyah Rahman |
   | 2 | Daniel Tan |
   | 3 | Mei Ling Wong |
   | 4 | Ravi Kumar |
   | 5 | Nur Hana |
   | 6 to 1000 | `Seed account 0006` and so on |

   Every account: `currency 'MYR'`, `balance 10000.0000`, `created_at = updated_at = '2026-01-01T00:00:00Z' + n seconds`. Existing accounts are never changed, because putting balances back is the reset mode's job (step 6).
6. Emit `init.completed` with counts: roles created, passwords set, settings changed, database created, migrations applied, accounts inserted. Exit 0. Any failure exits non-zero after emitting `init.failed` with the step, the exception class and the SQLSTATE.

**B3. The SCRAM function.** `dbinit/scram.py` holds `scram_verifier(password: str, salt: bytes, iterations: int) -> str` and a parser for stored verifiers, using `hashlib.pbkdf2_hmac`, `hmac` and `base64` only. Unit-test it against the RFC 7677 example, which Claude checked in a sandbox by reproducing the RFC's client proof and server signature: password `pencil`, salt `W22ZaJ0SNY7soEsUEjb6gQ==` (base64), 4096 iterations gives

```
SCRAM-SHA-256$4096:W22ZaJ0SNY7soEsUEjb6gQ==$WG5d8oPm3OtcPnkdi4Uo7BkeZkBFzpcXkuLmtbsT4qY=:wfPLwcE6nTWhTAmQ7tl2KeoiWGPlZqQxSrmfPwDl2dU=
```

The real proof is the database test in B4: a login through PgBouncer with the Secret's password succeeds after `db-init` set the verifier.

**B4. Database tests** (`tests/db/`, opt-in with `WALLET_DB_TESTS=1`):

1. **Idempotence.** Run `db-init`, take a snapshot, run it again, take a second snapshot. The snapshots must be equal and the second `init.completed` must report zero for every count. The snapshot is read as `postgres` and covers: for the three roles, a SHA-256 of `rolpassword` (never the verifier itself) and the role attributes; `pg_db_role_setting` for the three roles; `datdba` and `datacl` of `wallet`; `relacl` of the three tables; every `schema_migrations` row; the account count, the sum of balances, the maximum `updated_at` and an MD5 over all account rows ordered by `id`; the transaction count.
2. **Logins through PgBouncer.** `wallet_writer` connects to `wallet_rw` at `WALLET_POOL_HOST:WALLET_POOL_PORT`. `SHOW statement_timeout` returns `3s` and `pg_is_in_recovery()` returns false. `wallet_reader` connects to `wallet_ro` and gets `true`. If PgBouncer refuses a startup parameter that `asyncpg` sends, stop and report the parameter. The fix is either `ignore_startup_parameters` in the infrastructure repository or the pool's `server_settings`, and that choice is the user's.
3. **Seed content.** 1,000 accounts; accounts 1 to 5 have the five names and the five earliest `created_at` values; `seed_account_id(1)` exists with balance `10000.0000`.
4. Record the event loop the tests ran on. On Windows it should be `ProactorEventLoop` (context pass 7b), and these tests are the check that `asyncpg` works on it.

**Stop 1.** Tag `p4-s3-b-db` (annotated). Write `docs/checkpoints/p4-s3-b.md` covering Phases A and B (Section 8).

### Phase C: the two services (stop 2 at the end)

**C1. Shared pieces.**

1. **Pool.** `asyncpg.create_pool(host, port, user="wallet_writer", database="wallet_rw", password=..., min_size=0, max_size=10, timeout=2, statement_cache_size=0, reset=<no-op>)`. Created in the app's lifespan; start-up does not wait for the database. Every acquire uses `timeout=2`.
2. **HTTP client** (Transaction Service only). One `httpx2.AsyncClient` per process: `timeout=httpx2.Timeout(2.0)`, `trust_env=False` so a proxy variable on the machine cannot reroute internal calls, and a transport created with `retries=0`. Closed in the lifespan.
3. **Request context.** Middleware sets the request ID (`request_id_from_header(...)`, or a fresh UUIDv4 when that returns `None`) and the run ID (`run_id_from_header(...)`) in context variables.
4. **Error handlers.** `RequestValidationError` becomes 422 `VALIDATION_ERROR`. Every handled error and any unhandled exception produce an `ErrorEnvelope` through the contract's `make_error`, with `str(request_id)` passed in (context pass, conflict 5). An unhandled exception is 500 `INTERNAL_ERROR`.
5. **Database error mapping.** One function maps a database exception to a code, and the unit tests cover every branch:

   | When it happens | Response |
   |---|---|
   | Connect or acquire timeout, refused or broken connection, `asyncpg` interface errors on a closed connection, SQLSTATE class `08`, `57P01` to `57P03`, `57014` (statement timeout), `25006` (read-only transaction, a demoted primary), `53300`, or a PgBouncer error such as `query_wait_timeout`, before COMMIT was sent | 503 `DB_UNAVAILABLE` |
   | Any failure after COMMIT was sent and before its reply | 500 `INTERNAL_ERROR` (Section 3.3, item 2) |
   | Anything else (a bug: syntax, undefined column, constraint you did not expect) | 500 `INTERNAL_ERROR` |

   To tell the commit apart, run the transfer with an explicit `tr = conn.transaction(); await tr.start()` and wrap `await tr.commit()` on its own.
6. **`emit(event_type, **attrs)`.** Builds an `EventEnvelope` with the service label, the context's run ID and request ID, and writes `to_json_line(...)` to stdout. It catches every exception. On failure it writes one plain line to stderr (event type and exception class) and increments `wallet_events_dropped_total`. It never raises. Check `EVENT_TYPE_PATTERN` before choosing names; names below are suggestions.
7. **Events in step 3:** `service.started`, `service.stopping`; for T1, `transfer.rejected` (attrs: code), `transfer.failed` (attrs: code, phase `existence_check`, `db` or `commit`, exception class, SQLSTATE if any); `upstream.failed` from the existence check; `db.failed` from A2 and S1. No event for a success.
8. **Metrics** on `/metrics` (prometheus-client ASGI app, outside `/api`): `wallet_requests_total{route,status}`, `wallet_request_seconds{route}` (histogram), `wallet_db_errors_total{code}`, `wallet_upstream_errors_total{reason}`, `wallet_events_dropped_total`. No labels with IDs.
9. **`/healthz`** returns 200 without touching the database. **S1** (`/api/status/account` on the Account Service, `/api/status/transaction` on the Transaction Service, each serving only its own): acquire, `SELECT pg_is_in_recovery()`, timed. Database reachable and false: `db_role: primary`; true: `replica`; any error: `db_reachable: false`, `db_role: unknown`, `latency_ms: null`. S1 always returns 200 and emits `db.failed` on error.
10. **Uvicorn** started from `cli.py` with `loop="asyncio"`, `http="h11"`, `workers=1`, `access_log=False`, host `0.0.0.0`, port from `WALLET_PORT`.

**C2. Account Service.** A2 reads the account through the writer pool (the primary, through `wallet_rw`): 200 with `Account`, 404 `ACCOUNT_NOT_FOUND`, 503 `DB_UNAVAILABLE`.

**C3. Transaction Service, T1.** In this order:

1. Body validation by the contract model, 422 `VALIDATION_ERROR`. Check whether `TransferCreate` itself rejects equal account IDs. If it does, that case arrives as `VALIDATION_ERROR` instead of `SAME_ACCOUNT`; report it and do not change the contract.
2. `from_account_id == to_account_id`: 422 `SAME_ACCOUNT`. No I/O.
3. Existence check (Section 3.2, item 4).
4. One transaction on the writer pool:
   1. Lock the two account rows with two `SELECT ... FOR UPDATE` statements, lower UUID first, ordered in Python by `uuid.UUID` comparison. A missing row: 404 `ACCOUNT_NOT_FOUND`.
   2. Look up `id` in `transactions`. If it exists, compare the stored transfer with the request using validated values, so `"250.5"` equals `"250.50"` and an omitted `reference` equals `null`. If the contract has a helper for this comparison, use it. Equal: roll back and return 200 with the stored result. Different: roll back and return 409 `IDEMPOTENCY_CONFLICT`.
   3. Currencies differ: 422 `CURRENCY_MISMATCH`. This cannot happen while every account is MYR, but the code and a unit test exist.
   4. Sender balance below the amount: 422 `INSUFFICIENT_FUNDS`. Roll back; nothing is written.
   5. Update both balances, setting `updated_at = now()`. Insert the transaction with `kind 'transfer'`, both balances after, and `created_at = now()`. `now()` is the transaction's start time, so the response's `updated_at` equals `created_at`.
   6. Commit (C1, item 5).
   7. A unique violation on the insert means a concurrent request with the same `id` committed first. Roll back, read the stored row, and answer 200 or 409 as in step 2.
5. Return 201 `Transfer` from the values just written.

Locking before the idempotency lookup is deliberate: a concurrent duplicate waits on the row locks and then finds the first request's row. Putting the lookup before the existence check would add a primary read to every measured transfer, and the Load Generator never repeats an ID.

**C4. Unit tests** (no database; CI runs them):

1. The error mapping, every row of C1, item 5, including a failure raised by `commit()`.
2. The existence check against a fake Account Service built with `httpx2.MockTransport`: 404 on either side, 503 from A2, a timeout, a connection error, and that both calls are in flight at once (two fakes that each take 1.5 s finish in well under 3 s).
3. Lock order for both argument orders and for IDs that differ only in their last byte.
4. Idempotency comparison, including `"250.5"` and `"250.50"`, and an omitted versus null `reference`.
5. `emit()` with an invalid event type: nothing raised, one stderr line, the counter goes up.
6. A malformed `X-Run-Id` gives `run_id: null` and the request still succeeds; a valid `X-Request-Id` comes back in `ErrorEnvelope.request_id`; without one, the envelope carries a fresh canonical UUID.
7. Both IDs are forwarded on the existence check.
8. S1 output for the three database states.
9. `self-check`, the SCRAM verifier (B3), and settings refusing a missing variable without printing values.

**C5. Database tests** (dev loop, opt-in):

1. A transfer between two seed accounts returns 201, and a separate connection as `wallet_owner` through HAProxy shows both balances moved and one row with the right `from_balance_after`.
2. Repeat the same request: 200, identical body, still one row. The same `id` with a different amount: 409.
3. An amount above the sender's balance: 422 `INSUFFICIENT_FUNDS`, and the snapshot of both accounts and the transaction count is unchanged.
4. **Deadlock test for D119.** 50 concurrent transfers A to B and 50 B to A, RM 1.00 each: every one returns 201, there are no deadlock errors (SQLSTATE `40P01`), and the final balances are right.
5. **Concurrent duplicates.** 10 concurrent requests with the same `id` and payload: exactly one row, and every response is 201 or 200 with the same body.
6. **Statement cache off.** 200 sequential A2 calls through a pool of 10 under PgBouncer transaction mode: no "prepared statement" errors.
7. Run both services on Windows (`8001`, `8002`), then a `curl` transfer through the Transaction Service: 201. Record the request, the response and the row.

**Stop 2.** Tag `p4-s3-c-services`. Write `docs/checkpoints/p4-s3-c.md`.

### Phase D: image and CI (stop 3 at the end)

**D1. `.dockerignore`** at the repository root, allow-list style: ignore everything, then allow `contract/` and `services/`, then ignore `**/.venv`, `**/__pycache__`, `**/.pytest_cache` and `**/*.pyc`. Check the build context size in the build output: it must be in kilobytes or a few megabytes, not hundreds (context pass, conflict 8).

**D2. `services/Dockerfile`**, built from the root with `docker build -f services/Dockerfile .`:

1. Base `public.ecr.aws/docker/library/python:3.13-slim-trixie`, pinned by index digest. Check with `docker buildx imagetools inspect` that the index lists `linux/amd64` and `linux/arm64`, and record the Python patch version.
2. A builder stage that copies `uv` from `ghcr.io/astral-sh/uv:0.12.19`, pinned by digest, copies `contract/` and `services/`, and runs `uv sync --frozen --no-dev --no-editable` in `services/` with `UV_PYTHON_DOWNLOADS=never` and `UV_COMPILE_BYTECODE=1`.
3. A final stage that copies only the virtual environment, at the same absolute path (its scripts carry absolute shebangs), runs as a non-root user with a fixed uid, and sets `PYTHONUNBUFFERED=1` and `PYTHONDONTWRITEBYTECODE=1`.
4. `ENTRYPOINT ["wallet-services"]` in exec form, so Python is PID 1 and receives SIGTERM. No `CMD`: the Deployment and the Job pass the command.
5. A local build for `linux/amd64` and `docker run --rm <image> self-check`. Record the output.

**D3. The contract guard**, `.github/scripts/contract-guard.sh`, executable (`git update-index --chmod=+x`), LF line endings:

```bash
#!/usr/bin/env bash
set -euo pipefail
tag="$(git describe --tags --match 'contract-v*' --abbrev=0)"
if ! git diff --quiet "$tag" HEAD -- contract/; then
  echo "contract/ differs from $tag; tag a new contract version first" >&2
  git diff --stat "$tag" HEAD -- contract/ >&2
  exit 1
fi
echo "contract/ matches $tag"
```

Claude ran this in a scratch repository: it passes on a services-only change, fails on an untagged contract change, passes again after a new tag, and fails loudly in a shallow clone without tags. That last case is why the checkout needs `fetch-depth: 0`.

**D4. `.github/workflows/wallet-services-image.yml`.** Start from the reference workflow the user pastes (Section 4a, item 4).

1. Triggers: push to `main` touching `services/**`, `contract/**`, `.dockerignore`, `.github/workflows/wallet-services-image.yml` or `.github/scripts/contract-guard.sh`; and `workflow_dispatch`. A concurrency group so two runs never push at once.
2. Every action pinned by commit SHA, with the version in a comment (D73). Reuse the SHAs from the reference workflow wherever the same action appears.
3. `permissions: id-token: write, contents: read`.
4. Job `test`: checkout with `fetch-depth: 0`, the guard, uv 0.12.19, the contract tests in `contract/`, and the services' unit tests in `services/` with the `db` marker excluded.
5. Job `image`, after `test`: QEMU, Buildx, OIDC login to the role (`us-east-1`), ECR Public login, one build for `linux/amd64,linux/arm64` tagged `public.ecr.aws/i6w7o2q3/fyp/wallet-services:<version>-<sha7>`, where the version comes from `services/pyproject.toml`. Follow the reference workflow on provenance and attestation settings, so `pin-image.sh` reads the index the same way it reads PgBouncer's.
6. Smoke test: read each platform's own manifest digest from the index and `docker run` `self-check` on each. Never run both platforms from the index digest; that failed in the Patroni pipeline.
7. Write the tag and the index digest to the job summary.
8. If the run fails with "Not authorized to perform sts:AssumeRoleWithWebIdentity", stop and tell the user (register Volume 2, Section 10, item 41).

**D5. First CI run.** With the user's go-ahead, push `main`, `contract-v0.3.0`, `p4-s3-b-db` and `p4-s3-c-services`. The user may give a standing go-ahead for CI fix commits during Phase D; record that in the notes. After a green run, check from Git Bash: `docker buildx imagetools inspect public.ecr.aws/i6w7o2q3/fyp/wallet-services:<tag>` lists both platforms.

**Stop 3.** Run the exit check (Section 7). Tag `p4-s3-backend`. Write `docs/checkpoints/p4-s3-d.md`.

---

## 6. Common mistakes

1. **`uvicorn[standard]`.** It installs `uvloop` on Linux, and uvicorn's default `--loop auto` picks it up. The container then runs a different event loop from the one you tested.
2. **Trusting library defaults.** `asyncpg` waits 60 s to connect and forever for a pool slot. `httpx2` waits 5 s and reads proxy variables from the environment. Each one is a hidden delay or reroute inside the measured path.
3. **`min_size` left at 10.** The service then cannot start while the database is down, and the pool reconnects in the background, which D113 forbids.
4. **Setting `statement_timeout` or any other session setting on the connection.** PgBouncer in transaction mode refuses startup parameters it does not track, and a `SET` lands on whichever server connection serves that transaction.
5. **503 after a failed COMMIT.** The transfer may have committed. Only failures before COMMIT was sent may say "No money moved".
6. **Checking idempotency before taking the row locks.** Two concurrent duplicates both see no row, both debit, and the second then fails on the unique key and has to be rolled back and answered from the stored row (C3, step 4.7). Locking first lets the second request find the row directly. Forgetting the unique-violation path as well turns that case into a 500.
7. **Locking in request order.** A to B and B to A at the same moment deadlock. The concurrent test in C5 catches it; a test with a handful of requests usually does not.
8. **An event per success.** It floods stdout, and log rotation then deletes the failure events.
9. **`print()` without `PYTHONUNBUFFERED`.** In a container stdout is block-buffered, so events arrive late or are lost when the pod dies.
10. **Plaintext passwords in SQL.** `ALTER ROLE ... PASSWORD 'plain'` puts the password in the server log if the statement fails. Send the verifier.
11. **Editable install in the image.** The image would point at `/app/contract` and break the moment that path is not copied. Use `--no-editable`.
12. **`COPY ../contract`.** Docker cannot see outside its build context. Build from the repository root.
13. **Moving the virtual environment between stages.** Its scripts carry absolute paths. Copy it to the same path.
14. **Shallow checkout in CI.** `git describe` finds no tag and the guard fails.
15. **Running both platforms from the index digest in the smoke test.** Read each platform's manifest digest.
16. **CRLF.** `.gitattributes` forces LF, but check new `.sql`, `.sh` and `Dockerfile` files with `git ls-files --eol` before committing.
17. **Printing secrets while debugging.** Includes `env`, `set -x` with the env file sourced, and exception messages that echo a DSN.
18. **Treating a dropped port-forward as a service bug.** Check the forward first.

---

## 7. Exit check

Every result names the environment it ran in: Windows Python version, uv version, `asyncpg` version, event loop class, image tag and index digest. Laptop timings are not measurements (D59).

1. **`db-init` twice.** Through the dev loop, `db-init` runs twice. The second run's `init.completed` reports zero for every count, and the snapshot from B4, item 1 is identical before and after it.
2. **A transfer acknowledged through the real PgBouncer.** With both services running on Windows, a `curl` POST of a fresh UUIDv4 transfer between two seed accounts returns 201. A separate connection as `wallet_owner` through HAProxy's write port shows the row and both new balances, and `pg_is_in_recovery()` there is false. The user then runs, in WSL, `infra/scripts/routing-check.sh pgbouncer` and records that `SHOW POOLS` lists `wallet_rw` with user `wallet_writer`. That counter is the evidence the traffic went through PgBouncer.
3. **Tests.** The contract tests, the services' unit tests and the database tests all pass. Record the counts, and the event loop the database tests ran on.
4. **The image.** `docker buildx imagetools inspect public.ecr.aws/i6w7o2q3/fyp/wallet-services:<tag>` lists `linux/amd64` and `linux/arm64`. CI's smoke test ran `self-check` on both platforms and both reported Python 3.13, `wallet_contract` 0.3.0 and no `uvloop`.
5. **The guard.** CI's log shows `contract/ matches contract-v0.3.0`.

---

## 8. Report format

Three reports: `docs/checkpoints/p4-s3-b.md` (Phases A and B), `p4-s3-c.md` and `p4-s3-d.md`. Each has these sections:

1. **Summary.** What was built, the tag, and whether the phase's checks passed.
2. **Environment.** Versions as in Section 7.
3. **What was done.** One line per numbered item, with its commit.
4. **Evidence.** Each check with its command and output. Trim long output, but never trim a failure.
5. **Choices made.** Anything this brief left to you, with the reason.
6. **Deviations.** Anything that differs from this brief, with the reason. Mark each one that touches timeouts, retries, pooling or the write path.
7. **Questions for Claude.**
8. **Notes entries.** The CC numbers written in this phase.

The last report also states the image tag, the index digest for `pin-image.sh` in step 4, and the exact environment variable names the step 4 chart must set.
