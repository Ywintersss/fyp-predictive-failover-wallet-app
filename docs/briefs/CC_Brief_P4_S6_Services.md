# Claude Code brief: services phase step 6, application side

Save as `docs/briefs/CC_Brief_P4_S6_Services.md` in `D:\Projects\FYP\fyp-predictive-failover-wallet-app`. Written 9 Nov 2026 (Chat 20) from the decision register, plan v1.6 and your context pass `docs/checkpoints/p4-s6-context.md`. Where this brief and the register differ, the register wins; where this brief and the repository differ, stop and report.

---

## 0. How to work through this brief

1. Read the whole brief before changing anything. Then list every point where it conflicts with the repository or with itself, and wait for an answer before Phase A. If there are none, say so and start.
2. Work in the three phases of Section 6, in order. Each phase ends at a stop: write the checkpoint report, commit it, tag, and wait. Do not start the next phase until the user replies.
3. Commits follow D154: `p4-s6/N: <what>`, one per numbered item, named paths only (never `git add -A` or `.`). Annotated tags. Implementation notes go in a new file `docs/dev-notes/p4-s6.md`, numbered from CC-105, with a row added to `docs/dev-notes/IMPLEMENTATION_NOTES.md` and its "Current state" block updated.
4. Never touch the cluster, AWS or GitHub. No `kubectl`, `helm`, `aws` or `gh`. The user runs port-forwards, pushes and reads CI results.
5. Do not change anything under `contract/`. The CI guard (D158) refuses an image whose `contract/` differs from `contract-v0.3.0`. If you find you need a contract change, stop and report.
6. Files keep LF endings and plain ASCII punctuation: straight quotes, no em or en dashes.
7. When you are unsure between two readings, pick none: ask, or record both in the stop report.

## 1. Where things stand

From your context pass, HEAD `f27ae5f` on 9 Nov 2026:

1. `services/` has the Account Service (A2), the Transaction Service (T1), `db-init` and `self-check`. `query` and `notification` print "built in services phase step 6" and exit 2 (`cli.py:18, 131-133`).
2. `common.base_app()` is the shared factory; each service has its own `create_app()`.
3. Migration `001_core.sql` already supports top-ups (`kind`, nullable `from_account_id` and `from_balance_after`, the check at line 25). There is no notifications table and no index beyond the primary keys.
4. `transfer.failed` carries `phase` (`existence_check`, `db`, `commit`); a pool acquire timeout and a connect timeout both arrive as `TimeoutError` with `phase="db"`.
5. The frontend already proxies `/api` to the constant `http://localhost:8000` with `changeOrigin: false` (`frontend/vite.proxy.ts`), and plain `npm run dev` is real mode.
6. The image workflow is clean of the temporary claims step and has not yet run green on its committed form (item 56).
7. Last note CC-104. Baseline: 147 services unit tests, 13 database tests skipped, 195 contract tests.
8. Node 25.2.1 is first on the Git Bash PATH, outside `engines` (`>=24.15.0 <25`, `engine-strict=true`).

## 2. Decisions this brief rests on

Earlier entries (Volume 2): D113 (no pre-ping), D114 (roles, replica guard), D118 (reset with replica wait), D123 (`statement_cache_size=0`), D125 (`db-reset` CronJob template), D129 (Ingress), D149 and D150 (envelope, request ID), D155 (Python 3.13), D157 and D158 (path dependency, contract guard), D159 (uvicorn, one worker), D161 (A2 existence check), D162 (N1 now), D164 (pool settings), D165 (T1 order), D166 (error mapping), D167 (events and metrics), D168 (seed), D169 (image and workflow).

New in Chat 20 (9 Nov 2026), settled with the user:

| ID | Decision |
|---|---|
| D185 | The Query Service runs `SELECT pg_is_in_recovery(), inet_server_addr()::text` inside the same read-only transaction as each read. A `false` answer refuses that one request with 503 `DB_UNAVAILABLE`, a `query.refused` event and `wallet_query_refused_total`. Nothing is latched; the next request checks again |
| D186 | `phase="db"` on failure events splits into `acquire` and `query`. `existence_check` and `commit` stay. Every database failure event also carries `pool_size`, `pool_idle` and `pool_max` read at the moment of failure. No second attribute |
| D187 | N1 is sent for newly committed transfers only (not a 200 repeat, not a top-up), for the receiving account, as a FastAPI background task with its own 2 s client and no retry. N1 answers 204 and is idempotent on `(transaction_id, account_id)`. The task catches every `Exception`, counts `notifications_dropped_total{reason}` and never raises |
| D188 | `RequestContextMiddleware` stops the request clock when the last body chunk is sent, not when the app returns |
| D189 | Notifications live in the `wallet` database, reached through `wallet_rw` as `wallet_writer` (D114). Migration `002` adds the table, its grants and the history indexes |
| D190 | The reset is a new subcommand, `db-reset`. In one transaction as `wallet_owner` it truncates `notifications` and `transactions`, deletes every non-seed account (including A1 accounts) and restores the 1,000 seed rows. It then waits on the primary's `pg_stat_replication` until the expected number of replicas have replayed past the primary's WAL position |
| D191 | Step 6 makes no contract change and stays on `contract-v0.3.0`. `services/pyproject.toml` goes to 0.2.0 |
| D192 | The Vite proxy target comes from `WALLET_API_TARGET`, default `http://localhost:8000`. `changeOrigin` stays `false`; the Ingress will route on paths only |

## 3. Scope

**In:** migration 002; `db-reset`; the Query Service (Q1 to Q7); the Notification Service (N1 to N3); T2, T3 and A1; the N1 call; the `phase` split; the middleware clock; new metrics; settings and CLI changes; the Vite proxy target; version 0.2.0; one CI build; the stop reports.

**Out:** any file under `contract/`; frontend changes beyond the proxy target and its tests; the infrastructure repository (chart, Ingress, scrape jobs, CronJob); the Load Generator; an envelope body for unmatched paths (there is no fitting `ErrorCode` without a contract change, so the default 404 body stays).

## 4. Specification

### 4.1 Migration `002_<name>.sql`

Pick a name matching the pattern in `dbinit/migrate.py:16`, for example `002_notifications_and_indexes.sql`.

1. `notifications` table:
   - `id`: the type that matches the contract's notification ID. Read `Notification`, `NotificationPage`, `MarkReadRequest` and `MarkReadResult` in `contract/wallet_contract/models/` first and report the type at stop 1. If it is a UUID, the server generates `uuid4`.
   - `account_id uuid NOT NULL REFERENCES accounts(id)`.
   - `transaction_id uuid NOT NULL REFERENCES transactions(id)`.
   - `message text NOT NULL CHECK (char_length(message) BETWEEN 1 AND 280)`.
   - `amount numeric(19,4) NOT NULL CHECK (amount > 0)`, `currency char(3) NOT NULL DEFAULT 'MYR'`.
   - `read_at timestamptz` (null means unread), `created_at timestamptz NOT NULL DEFAULT now()`.
   - `UNIQUE (transaction_id, account_id)`.
   - Any further column only if a contract model needs it; report it.
2. Grants: `SELECT, INSERT, UPDATE ON notifications TO wallet_writer`; `SELECT ON notifications TO wallet_reader`. No DELETE to anyone.
3. Indexes, plain `CREATE INDEX` (the migration runs inside a transaction, so `CONCURRENTLY` would fail):
   - `accounts (created_at, id)` for Q1.
   - `transactions (from_account_id, created_at DESC, id DESC) WHERE from_account_id IS NOT NULL`.
   - `transactions (to_account_id, created_at DESC, id DESC)`.
   - `notifications (account_id, created_at DESC, id DESC)`.
   - Add one more only if a Q or N query plan needs it, and say why in the notes.

### 4.2 `db-reset`

1. New subcommand `db-reset`, dispatched in `cli.main()` and listed in `USAGE`. A new module `dbinit/reset.py` that reuses `build_rows()` from `dbinit/seed.py`.
2. Settings (its own loader, least privilege): `WALLET_INIT_HOST`, `WALLET_INIT_PORT`, `WALLET_SUPERUSER_PASSWORD`, `WALLET_OWNER_PASSWORD`, plus `WALLET_RESET_REPLICAS` (required, integer 0 or more, no default) and `WALLET_RESET_TIMEOUT_S` (default 60). It does not read the writer or reader password.
3. Steps, each a named `step` for `reset.failed`:
   1. `connect_superuser`, then `check_primary` (refuse if `pg_is_in_recovery()` is true), as `db-init` does.
   2. `check_schema`: connect as `wallet_owner` to `wallet`, and refuse unless `migrate.plan()` reports nothing pending. The reset never migrates.
   3. `reset`: one transaction as `wallet_owner`:
      ```sql
      -- counts first, for the event
      SELECT count(*) FROM transactions;  SELECT count(*) FROM notifications;
      TRUNCATE notifications, transactions;
      DELETE FROM accounts WHERE id <> ALL($1::uuid[]);          -- $1 = the 1,000 seed IDs
      INSERT INTO accounts (id, owner_name, currency, balance, created_at, updated_at)
      SELECT id, owner_name, 'MYR', balance, at, at
      FROM unnest($1::uuid[], $2::text[], $3::numeric[], $4::timestamptz[]) AS s (id, owner_name, balance, at)
      ON CONFLICT (id) DO UPDATE SET owner_name = EXCLUDED.owner_name, currency = EXCLUDED.currency,
        balance = EXCLUDED.balance, created_at = EXCLUDED.created_at, updated_at = EXCLUDED.updated_at
      WHERE (accounts.owner_name, accounts.currency, accounts.balance, accounts.created_at, accounts.updated_at)
        IS DISTINCT FROM (EXCLUDED.owner_name, EXCLUDED.currency, EXCLUDED.balance, EXCLUDED.created_at, EXCLUDED.updated_at);
      ```
   4. `replicas`: on the superuser connection, read `target := pg_current_wal_lsn()` after the commit, then every 0.25 s on the monotonic clock run
      ```sql
      SELECT count(*) FROM pg_stat_replication
      WHERE state = 'streaming' AND replay_lsn IS NOT NULL AND replay_lsn >= $1::pg_lsn;
      ```
      until the count reaches `WALLET_RESET_REPLICAS`, or fail when `WALLET_RESET_TIMEOUT_S` has passed. Also record the total row count of `pg_stat_replication` on the last poll.
4. On success, emit `reset.completed` with `transactions_removed`, `notifications_removed`, `accounts_deleted`, `accounts_restored`, `replicas_expected`, `replicas_caught_up`, `replicas_seen`, `target_lsn` and `wait_ms`, and exit 0. On failure, emit `reset.failed` with `step`, `exception`, `sqlstate` (and for `replicas` the counts), and exit 1.
5. Sandbox result (Claude, 9 Nov 2026, PostgreSQL 16, one primary and two streaming replicas, asyncpg 0.32.0). After 500 transfers, 500 notifications, one A1 account with a top-up and one edited seed name, this SQL:
   - restored a snapshot hash identical to the fresh seed on the primary and on a replica, with counts 501, 500, `DELETE 1` and `INSERT 0 501`;
   - on a second run, reported 0, 0, `DELETE 0` and `INSERT 0 0`;
   - with one replica stopped, timed out with 1 of 2 caught up, because the stopped replica simply disappears from `pg_stat_replication`.

   asyncpg returns `pg_current_wal_lsn()` as a Python `int` and accepts it back as `$1::pg_lsn`, so keep the comparison in SQL.

### 4.3 Settings and the CLI

1. `ServiceSettings` gains `reader_password` (read from `WALLET_READER_PASSWORD`, required for `query` only) and `notification_url` (from `WALLET_NOTIFICATION_URL`, required for `transaction` only). Keep the rule that a missing variable stops start-up with its name and never its value.
2. Replace the `if/else` in `cli._serve()` with a table from command to app factory and required settings, for `account`, `transaction`, `query` and `notification`. Remove `STEP_6_COMMANDS`.
3. `self-check` keeps every current check and also reports the migrations list (now `001_core.sql` and the new `002` file) and that all four app factories import. The contract version check stays `0.3.0`.

### 4.4 The `phase` split (D186)

1. In `transaction/logic.py`, get the connection in its own `try`: a failure in `pool.acquire(timeout=ACQUIRE_TIMEOUT_S)` is `phase="acquire"`; any failure after that and before COMMIT is sent is `phase="query"`; `commit` is unchanged. Release the connection on every path. A connection leaked on an error path fills the pool and turns later failures into false `acquire` failures.
2. `acquire` covers both the wait for a free slot and opening a new connection, because asyncpg connects inside `acquire()`. The pool attributes tell the two apart: `pool_size == pool_max` with `pool_idle == 0` at failure means the pool was full. Read them with `pool.get_size()` and `pool.get_idle_size()`.
3. Apply the same helper to every database failure event: `transfer.failed`, the new `topup.failed`, and `db.failed` in every service, including S1.

### 4.5 Request clock (D188)

In `RequestContextMiddleware`, wrap `send`. Stop the clock when a message of type `http.response.body` with `more_body` false has been sent. If no body was sent (an exception before the response), stop it in `finally` as today. `wallet_request_seconds` and `wallet_requests_total` both use that end time.

Sandbox result: with a 1 s background task, the time at the last body was 0.0 s, and the time after the app returned was 1.0 s.

### 4.6 Query Service (D185)

1. Package `query/` with `create_app`. Its pool is a reader pool: the same settings as `create_writer_pool` (D164, D123, no-op reset), but `database=POOL_DB_RO` and `user=wallet_reader` with the reader password. `app.state.pool` is that pool, so S1 reports `db_role` from a replica as it should.
2. Every Q route runs through one helper:
   ```python
   conn = await pool.acquire(timeout=ACQUIRE_TIMEOUT_S)          # phase "acquire" on failure
   try:
       async with conn.transaction(readonly=True):                # asyncpg sends BEGIN READ ONLY
           in_recovery, server = await conn.fetchrow(
               "SELECT pg_is_in_recovery(), inet_server_addr()::text")
           if not in_recovery:
               ...  # query.refused (route, server), wallet_query_refused_total{route}, 503 DB_UNAVAILABLE
           return await read(conn)                                 # phase "query" on failure
   finally:
       await pool.release(conn)
   ```
   The check and the read must share one transaction on one connection. Under PgBouncer's transaction pooling, a check run in its own transaction says nothing about the server that runs the next one.
3. Routes, models and errors are exactly as in `contract-v0.3.0` (your context pass, Section 3.3.2). Behaviour comes from the contract descriptions, README rules 7, 10, 12, 14 and 15, and `frontend/SCREENS.md`. The MSW handlers in the frontend are a reference for shapes; where they and the contract disagree, the contract wins, and you report the difference.
   - Q1: `ORDER BY created_at, id`, keyset pagination on `(created_at, id)`, default limit 50.
   - Q3: newest first, `ORDER BY created_at DESC, id DESC`, keyset on the same pair. `direction=in` means received transfers and top-ups; `out` means sent transfers.
   - Q5: month boundaries in `Asia/Kuala_Lumpur`, computed in SQL (`(make_date(y, m, 1)::timestamp AT TIME ZONE 'Asia/Kuala_Lumpur')`), never in the session time zone. `money_in` includes top-ups.
   - Q6: stop at 10,000 rows with the line `# truncated at 10000 rows`, and send errors as a JSON envelope.
   - Q2, Q4 and Q7: as the contract describes.
4. Cursors are opaque to clients. Use one format for every paginated route, for example base64url of the sort key. A malformed or foreign cursor gives 422 `VALIDATION_ERROR`, never 500.
5. Unknown accounts give 404 `ACCOUNT_NOT_FOUND`, where the contract lists it.

### 4.7 Notification Service

1. Package `notification/` with `create_app`, a writer pool (`wallet_rw`, `wallet_writer`), S1 at `/api/status/notification`.
2. N1 `POST /internal/notifications`: validate `NotificationCreate`; `INSERT ... ON CONFLICT (transaction_id, account_id) DO NOTHING`; answer 204 with no body, for a new row and a repeat alike. A repeat with a different body keeps the first row; record that as a limitation in the notes.
3. N2 `GET /api/notifications` and N3 `POST /api/notifications/read`, exactly as the contract models and README rule 13 say. N3 marks every notification of the account whose `(created_at, id)` is at or before that of `up_to_id`; an unknown `up_to_id` gives 422. Both read the primary through the writer pool, so a "Mark all as read" is visible on the next N2.

### 4.8 The N1 call (D187)

1. The Transaction Service lifespan creates a second client with `make_client(settings.notification_url)` (2 s, `trust_env=False`, `retries=0`) and closes it on shutdown.
2. After a transfer commits and the response is a new 201, add one background task through FastAPI `BackgroundTasks` (README rule 6). Never on a 200 repeat, an error or a top-up.
3. Body: `transaction_id`, `account_id` = the receiving account, `amount`, and `message`, for example `Received RM 12.34 from Aisyah Rahman`. Use the sender's name only if it is already read under the row lock without a new query; otherwise send `Received RM 12.34`. Forward `X-Run-Id` and `X-Request-Id`; the background task still runs inside the request's context.
4. The task wraps everything in `try ... except Exception`. Any exception or any status other than 204 counts `notifications_dropped_total` with `reason` (`timeout`, `connect`, `status` or `other`) and emits `notification.dropped` with `reason`, `exception` and `status`. It never raises.
5. Why this rule is strict. Sandbox, uvicorn 0.54.0, Starlette 1.7.0, FastAPI 0.141.1, one keep-alive connection:
   - A background task that sleeps 2 s does not delay the next request on that connection (2 ms).
   - A background task that raises closes the connection under the next, unrelated request, which fails with "Server disconnected without sending a response".

   The Load Generator reuses keep-alive connections, so a raising N1 would record a `conn_error` on another request with no fault injected.

### 4.9 T2, T3 and A1

1. T2 `POST /api/topups` (Transaction Service), README rule 2, no Account Service call. One transaction on the writer pool:
   1. `SELECT ... FROM accounts WHERE id = $1 FOR UPDATE`; no row gives 404 `ACCOUNT_NOT_FOUND`.
   2. Look up `id` in `transactions`: the same top-up returns 200 with the stored result; anything else returns 409 `IDEMPOTENCY_CONFLICT`.
   3. Update the balance with `updated_at = now()`, insert the row with `kind='topup'`, `from_account_id` null and `to_balance_after`, then commit.

   A repeat answers `updated_at` from the stored `created_at`, which is the same value because `now()` is the transaction start (D165). Failures emit `topup.failed` and `topup.rejected` with the same attributes as the transfer events. No N1.
2. T3 `GET /api/transactions/{transaction_id}` (Transaction Service), on the primary through the writer pool, names joined at query time (README rule 14); 404 `TRANSACTION_NOT_FOUND`.
3. A1 `POST /api/accounts` (Account Service). With an `id`: `INSERT ... ON CONFLICT (id) DO NOTHING RETURNING`; on a conflict, read the row and answer 200 if `owner_name` and `currency` match, else 409. Without an `id`: generate `uuid4` and answer 201. The new balance is 0.0000 and `created_at = updated_at = now()`.

### 4.10 Frontend proxy target (D192)

1. `vite.proxy.ts`: `apiProxy(mockEnabled, target)`. `vite.config.ts` reads `WALLET_API_TARGET` from the environment (do not use the `VITE_` prefix, which would expose it to the client bundle). The default is `http://localhost:8000`. A value that does not start with `http://` or `https://` fails start-up with a clear message. `changeOrigin` stays `false`.
2. Update `vite.proxy.test.ts` and `vite.config.test.ts`.
3. Read, do not change: does `useFrozen()` in `frontend/src/app/runStatus.tsx` return true while a run is active, and does it then stop the reads in `useWalletQuery`? Report it with line references at stop 3. Meeting 2 needs balances moving in the UI during a run.
4. Run the frontend typecheck and tests under Node 24. In the same command, run `eval "$(fnm env --shell bash)" && fnm use`, because the Git Bash profile's fnm line is broken and Node 25 is first on the PATH. If Node 24 is not available, stop and report.

### 4.11 Metrics

New: `notifications_dropped_total{reason}` (Transaction Service) and `wallet_query_refused_total{route}` (Query Service). Every service already mounts `/metrics`; Query and Notification get it through `base_app`. No ID labels anywhere (D167).

## 5. Tests

### 5.1 Unit (no database)

1. Query guard: `true` serves; `false` gives 503 `DB_UNAVAILABLE`, one `query.refused` and the counter; the next request with `true` serves again. Assert that the check and the read ran on the same fake connection inside one read-only transaction.
2. Cursors: Q1 and Q3 round trips; a malformed cursor gives 422.
3. N1:
   - sent once after a new 201;
   - not sent after a 200 repeat, a top-up or an error;
   - each failure kind (timeout, connect, status 500, any other `Exception`) counts one drop with its reason and returns normally;
   - forwards both headers.
4. Keep-alive guard: start the Transaction app under uvicorn in a thread on `127.0.0.1` with a stub notification target that fails, and send two requests over one keep-alive connection (`httpx2`, `max_connections=1`). The second must succeed. This is the sandbox case in 4.8 turned into a regression test.
5. Clock: a route with a 1 s background task records a duration under 0.5 s.
6. `phase`: an acquire timeout gives `acquire` with the three pool attributes; a query error gives `query`; a commit error gives `commit`; the connection is released in every case.
7. Settings and CLI:
   - `query` without the reader password and `transaction` without the notification URL refuse to start, naming the variable;
   - `db-reset` without `WALLET_RESET_REPLICAS` refuses;
   - all four services start through the dispatch table;
   - an unknown command exits 2.
8. T2, T3 and A1 routes against fakes, including the 200 and 409 repeats.
9. The contract tests stay at 195 and pass unchanged.

### 5.2 Database tests (`WALLET_DB_TESTS=1`, development loop)

The user starts the port-forwards and sources `~/.fyp-wallet-dev.env` (passwords only; hosts and ports come from your own test settings, as today).

1. `db-init` applies `002` once, and a second run reports zeros.
2. Reset:
   - dirty the database with transfers, top-ups, one A1 account, notifications and one edited seed name;
   - run `db-reset` through HAProxy's write port with `WALLET_RESET_REPLICAS=2`;
   - the accounts snapshot equals the fresh-seed snapshot (a hash of every column), and `transactions` and `notifications` are empty;
   - a second run reports zeros;
   - a run with `WALLET_RESET_REPLICAS=3` fails at step `replicas` within `WALLET_RESET_TIMEOUT_S` (set it to 5 s for the test) and exits 1. That proves the count rule without stopping a replica.
3. The Query Service through PgBouncer's `wallet_ro`: Q2 answers 200, and S1 reports `db_role` `replica`.
4. End to end with all four services run locally on separate `WALLET_PORT`s: A1, T2, T1, T3, then N2 shows the transfer notice and N3 marks it read.

Do not run a reset while the Load Generator or any other check uses the cluster. The reset takes `ACCESS EXCLUSIVE` locks (D118).

## 6. Phases and stops

### Phase A: database

1. `p4-s6/1`: commit this brief, the context pass report, and the new notes file with its index row.
2. Tool check, recorded in the notes: `uv` 0.12.19, Python 3.13.x in `services/`, Node 24 through fnm, and whether the port-forwards are up (ask the user).
3. Migration 002 (4.1).
4. `db-reset` with its settings, the CLI entry, and the unit and database tests (4.2, 5.2 items 1 and 2).

**Stop 1:** report `docs/checkpoints/p4-s6-a.md`, with:
- the notification ID type;
- every index created, with the query it serves;
- the reset's two event lines from the database test;
- test counts.

Tag `p4-s6-a-db`.

### Phase B: services

1. CLI table and settings (4.3).
2. `phase` split and pool attributes (4.4).
3. Request clock (4.5).
4. Query Service (4.6).
5. Notification Service (4.7).
6. N1 call (4.8).
7. T2, T3 and A1 (4.9).
8. Metrics (4.11).
9. The unit and database tests for each, in the same commit as the code they test.

**Stop 2:** report `docs/checkpoints/p4-s6-b.md`, with:
- the route table as built, with each route's SQL;
- every place where you followed the contract over the MSW mock;
- one sample line of each new event;
- `/metrics` output from one request per service;
- test counts.

Tag `p4-s6-b-services`.

### Phase C: frontend target and the image

1. The proxy target and its tests, and the `useFrozen` reading (4.10).
2. `services/pyproject.toml` to 0.2.0, `uv lock`, and `self-check` additions (4.3, item 3).
3. Check that `contract/` still matches `contract-v0.3.0` (`git diff --stat contract-v0.3.0 HEAD -- contract/` prints nothing), then stop and ask the user to push `main`. The push triggers `wallet-services-image`.
4. When the user reports the run, record:
   - the tag `0.2.0-<sha7>`;
   - the index digest from `docker buildx imagetools inspect`, which the user runs;
   - the guard line;
   - both self-check results.

   A failed run is fixed and pushed again. Count the CI loops in the notes (D136 revisit trigger: more than five a day).

**Stop 3:** report `docs/checkpoints/p4-s6-c.md`, with:
- the image reference and digest;
- the `useFrozen` finding;
- and for the infrastructure side, a table of every environment variable each command reads (`account`, `transaction`, `query`, `notification`, `db-init`, `db-reset`), required or not, with the value the chart should set where it is fixed. For example, `WALLET_NOTIFICATION_URL=http://notification.wallet.svc.cluster.local:8000`, and `WALLET_RESET_REPLICAS=2` on kind.
- the Ingress path table: `Exact` rules for the four `/api/status/<service>` paths; `Prefix` rules for `/api/accounts`, `/api/transfers`, `/api/topups`, `/api/transactions`, `/api/query` and `/api/notifications`; nothing for `/internal`; and a note that `/api/loadgen/status` is not served by anything yet.

Tag `p4-s6-services` once the user confirms the image is green.

## 7. Exit check, application side

1. Services unit tests pass (147 plus the new ones), contract tests pass at 195, frontend typecheck and tests pass under Node 24.
2. The database tests in 5.2 pass in the development loop, including the reset snapshot match and the 3-replica failure.
3. `contract/` matches `contract-v0.3.0`, and CI's guard printed `contract/ matches contract-v0.3.0`.
4. The committed workflow ran green on the step 6 commit (the first green run of the committed file, item 56):
   - it pushed `public.ecr.aws/i6w7o2q3/fyp/wallet-services:0.2.0-<sha7>` with both platforms;
   - `self-check` passed on each, listing both migrations.
5. The tags `p4-s6-a-db`, `p4-s6-b-services` and `p4-s6-services` are pushed.

The plan's cluster checks (services healthy in the cluster, Prometheus targets up, a reset through the CronJob, the UI through the Ingress) belong to the infrastructure brief that follows.

## 8. Common mistakes

1. **Running the replica check in its own transaction or on a separately acquired connection.** Under transaction pooling, the next transaction can land on another server, so the check proves nothing about the read.
2. **Pointing the Query pool at `wallet_rw`.** It would reach the primary, and the guard would refuse every request.
3. **Letting the N1 task raise**, or catching it only around the HTTP call. Any exception in the task closes the keep-alive connection under the next request (4.8).
4. **Starting N1 with `asyncio.create_task` instead of `BackgroundTasks`.** README rule 6 names `BackgroundTasks`, and a task with no reference held can be garbage-collected mid-flight.
5. **Sending N1 for a 200 repeat or a top-up.** It duplicates notices, or sends ones the contract does not define.
6. **Measuring request time after the app returns.** N1's up to 2 s then lands in T1's latency (4.5).
7. **Acquiring a connection by hand and missing `release()` on an error path.** The pool leaks until it is full, and every later failure looks like `acquire`.
8. **`TRUNCATE transactions` on its own.** It fails because `notifications` references it. Truncate both in one statement. Never truncate `accounts`; delete non-seed rows and upsert the seed.
9. **An upsert without the `IS DISTINCT FROM` guard.** A no-op reset would then rewrite 1,000 rows, write WAL, and report non-zero counts.
10. **A replica wait that only checks the rows present in `pg_stat_replication`.** A stopped replica is absent, so the wait passes. Compare against the expected count.
11. **Comparing LSNs as strings in Python.** Compare them in SQL.
12. **Q5 month boundaries in the session time zone instead of `Asia/Kuala_Lumpur`.**
13. **`CREATE INDEX CONCURRENTLY` in a migration.** Migrations run inside a transaction.
14. **Any edit under `contract/`.** CI refuses the image. Stop and report instead.
15. **Running `npm` with Node 25.** `engine-strict` refuses it, and a partial install would leave `node_modules` inconsistent.
16. **Committing with `git add -A`.** It picks up `.playwright-mcp/` and scratch files.
