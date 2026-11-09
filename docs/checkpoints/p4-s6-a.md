# P4-S6 stop 1: Phase A (database)

Written 9 Nov 2026. Brief `docs/briefs/CC_Brief_P4_S6_Services.md`, Phase A. Notes CC-105 to CC-110 in `docs/dev-notes/p4-s6.md`.

## Commits

| Commit | Item |
|---|---|
| `97c6e25` p4-s6/1 | Brief, context pass, notes file and index row (CC-105, CC-106) |
| `9cc47c9` p4-s6/2 | Tool check (CC-107) |
| `1c0ebb9` p4-s6/3 | Migration 002 (CC-108) |
| `de43809` p4-s6/4 | `db-reset`, its settings, the CLI entry and tests (CC-109) |
| p4-s6/5 | Database test fix and this report (CC-110) |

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

## The reset's two event lines (database test, 9 Nov 2026)

After dirtying the database with a transfer, a top-up, one A1-style account, a notification and one edited seed name, `db-reset` with `WALLET_RESET_REPLICAS=2`:

```
{"event_id":"9faa3ed2-faef-4e63-88d4-2d240373165e","schema_version":1,"event_type":"reset.completed","emitted_at":"2026-11-09T14:29:03.600105Z","service":"db-reset","run_id":null,"request_id":null,"attrs":{"transactions_removed":2,"notifications_removed":1,"accounts_deleted":1,"accounts_restored":3,"replicas_expected":2,"target_lsn":"0/55435D8","replicas_caught_up":2,"replicas_seen":2,"wait_ms":48}}
```

With `WALLET_RESET_REPLICAS=3` and `WALLET_RESET_TIMEOUT_S=5`, exit 1:

```
{"event_id":"b8df906a-8f6a-46c2-aa93-064177476e10","schema_version":1,"event_type":"reset.failed","emitted_at":"2026-11-09T14:31:00.798618Z","service":"db-reset","run_id":null,"request_id":null,"attrs":{"step":"replicas","exception":"ReplicaWaitTimeout","sqlstate":null,"replicas_expected":3,"replicas_caught_up":2,"replicas_seen":2}}
```

The `reset.completed` line comes from the first database run. In that run the test then failed on its own expectation (`accounts_restored >= 4`; 3 is correct, see CC-110), before the hash checks. In the rerun after the fix, the first reset removed 105 transactions left by the step 3 transfer tests and restored 7 accounts. The second reset reported zeros (`0, 0, 0, 0`, `wait_ms` 45), and the accounts hash matched the fresh seed on the primary and through PgBouncer's `wallet_ro` on a replica, with `transactions` and `notifications` empty. Replica waits took 45 to 53 ms.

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
