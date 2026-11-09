# P4-S6 stop 1: Phase A (database)

Written 9 Nov 2026. Brief `docs/briefs/CC_Brief_P4_S6_Services.md`, Phase A. Notes CC-105 to CC-110 in `docs/dev-notes/p4-s6.md`.

## Commits

| Commit | Item |
|---|---|
| `97c6e25` p4-s6/1 | Brief, context pass, notes file and index row (CC-105, CC-106) |
| `9cc47c9` p4-s6/2 | Tool check (CC-107) |
| `1c0ebb9` p4-s6/3 | Migration 002 (CC-108) |
| `de43809` p4-s6/4 | `db-reset`, its settings, the CLI entry and tests (CC-109) |
| `19aab3f` p4-s6/5 | Database test fix and this report (CC-110). Tag `p4-s6-a-db` (annotated) points here |
| p4-s6/6 | Stop 1 follow-ups: computed lower bound, isolation check, rerun event lines (CC-110 amended) |

## Notification ID type

`uuid`. The contract's `Notification.id` is `UUID` (`contract/wallet_contract/models/notifications.py:12`), so the server generates `uuid4`. The contract's `read: bool` is `read_at IS NOT NULL`. `NotificationCreate` (N1) carries no ID. No column beyond brief 4.1 was needed.

## Indexes in migration 002

| Index | Definition | Serves |
|---|---|---|
| `accounts_created_at_id_idx` | `accounts (created_at, id)` | Q1: `ORDER BY created_at, id` with keyset on the pair |
| `transactions_from_created_idx` | `transactions (from_account_id, created_at DESC, id DESC) WHERE from_account_id IS NOT NULL` | Q3 `direction=out`; the sent side of Q4, Q5 and Q7 |
| `transactions_to_created_idx` | `transactions (to_account_id, created_at DESC, id DESC)` | Q3 `direction=in` (received transfers and top-ups); the received side of Q5 and Q7 |
| `notifications_account_created_idx` | `notifications (account_id, created_at DESC, id DESC)` | N2 newest first with keyset; N3's "at or before `up_to_id`" update; the unread count |
| `notifications_transaction_id_account_id_key` | from `UNIQUE (transaction_id, account_id)` | N1's `ON CONFLICT (transaction_id, account_id) DO NOTHING` |

All are plain `CREATE INDEX` inside the migration's transaction. No further index was added; Phase B adds one only if a Q or N plan needs it.

## The reset's event lines (database test, 9 Nov 2026, 14:49 to 14:50 UTC)

Captured whole in a rerun of `tests/db/test_reset.py` (3 passed) at commit p4-s6/6. The database held leftovers from the step 3 T1 tests of the previous full suite.

First reset, `WALLET_RESET_REPLICAS=2`, after `_dirty()`:

```
{"event_id":"32a70e3d-b121-428c-845d-18adf442f6dc","schema_version":1,"event_type":"reset.completed","emitted_at":"2026-11-09T14:49:55.037653Z","service":"db-reset","run_id":null,"request_id":null,"attrs":{"transactions_removed":105,"notifications_removed":1,"accounts_deleted":1,"accounts_restored":7,"replicas_expected":2,"target_lsn":"0/56C2E88","replicas_caught_up":2,"replicas_seen":2,"wait_ms":48}}
```

Second reset, nothing to do:

```
{"event_id":"422db456-c1c7-4eeb-8ec6-6ca22d5921d6","schema_version":1,"event_type":"reset.completed","emitted_at":"2026-11-09T14:50:07.334341Z","service":"db-reset","run_id":null,"request_id":null,"attrs":{"transactions_removed":0,"notifications_removed":0,"accounts_deleted":0,"accounts_restored":0,"replicas_expected":2,"target_lsn":"0/56E1DF8","replicas_caught_up":2,"replicas_seen":2,"wait_ms":44}}
```

`WALLET_RESET_REPLICAS=3`, `WALLET_RESET_TIMEOUT_S=5`, exit 1:

```
{"event_id":"aa351f3c-7036-4f36-8dd0-aa86c54ce810","schema_version":1,"event_type":"reset.failed","emitted_at":"2026-11-09T14:50:18.879665Z","service":"db-reset","run_id":null,"request_id":null,"attrs":{"step":"replicas","exception":"ReplicaWaitTimeout","sqlstate":null,"replicas_expected":3,"replicas_caught_up":2,"replicas_seen":2}}
```

**Why 7 restored.** The reset test dirties seeds 10, 11 and 12 (`DIRTIED_SEEDS`, 3 distinct rows). The step 3 T1 tests left seeds 10 and 11 (`PLAIN`, overlapping), 20 and 21 (`DEADLOCK`: balances net to zero but `updated_at` changed, so the `IS DISTINCT FROM` guard still restores them), and 30 and 31 (`DUPLICATE`). Seeds 40 to 44 are only read. The union is {10, 11, 12, 20, 21, 30, 31}: 7. The test asserts `accounts_restored >= len(DIRTIED_SEEDS)`. The 105 transactions are the T1 tests' rows plus the reset test's 2; the 1 deleted account is the A1-style one.

After each passing run, the accounts hash matched the fresh seed on the primary and through PgBouncer's `wallet_ro` on a replica, with `transactions` and `notifications` empty. Replica waits took 44 to 53 ms. The first database run on this stack failed on the test's own literal (`>= 4`) before the hash checks; see CC-110.

## Test isolation

Database files run in name order: `test_db_init.py`, `test_reset.py`, `test_services.py`. No test after the reset depends on data written before it. `test_services.py` reads balances before and after each call and asserts the difference, and its only precondition is that its seed rows exist with enough balance, which the reset guarantees (RM 10,000.00 each). `test_db_init.py` runs before the reset and runs `db-init` itself in every test. No change was needed. Phase B's database tests follow the same rule: assert deltas or seed what they need.

## Test counts

| Suite | Result |
|---|---|
| Services, unit only | 181 passed, 17 skipped (147 before; 34 new) |
| Services with `WALLET_DB_TESTS=1` | 198 passed in 121 s |
| Contract | 195 passed |
| `git diff --stat contract-v0.3.0 HEAD -- contract/` | empty |

The cluster was built from scratch by the user (`bootstrap-local.sh`, Patroni 1 leader and 2 streaming replicas). Port-forwards: HAProxy `localhost:5000`, PgBouncer `localhost:6432`.

## For the user

1. **The cluster's database now records migration 002.** The deployed image `0.1.0-b38d8b3` ships only `001_core.sql`, so if its `db-init` runs again (a reinstall of the release) it refuses with "migration 002 is recorded but its file is missing". The running Account and Transaction pods are not affected. The step 6 image fixes it. Until then, a rebuild from scratch is the way back.
2. The dev database was reset by the tests and is now at the fresh seed, with an empty `transactions` table.
3. No deviation candidates in Phase A. The reset and migration are outside the measured request path.
