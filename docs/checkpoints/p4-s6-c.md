# P4-S6 stop 3: Phase C (frontend target and the image)

Written 10 Nov 2026. Brief `docs/briefs/CC_Brief_P4_S6_Services.md`, Phase C. Notes CC-124 to CC-127 in `docs/dev-notes/p4-s6.md`.

## Commits

| Commit | Item | Note |
|---|---|---|
| `7959e1a` p4-s6/20 | Vite proxy target from `WALLET_API_TARGET`, `useFrozen` reading (4.10) | CC-124 |
| `256e24e` p4-s6/21 | wallet-services 0.2.0, `self-check` reports all four apps (4.3, item 3) | CC-125 |
| `c8efbc5` p4-s6/22 | This report | CC-126 |
| p4-s6/23 | Stop 3 review: stop 2 fixes, uvloop comparison, CI guard line | CC-127 |

Earlier stop commits: `p4-s6/15` (stop 2 report) is `0af5b73`, and the annotated tag `p4-s6-b-services` points at it. `p4-s6/5` is `19aab3f`, tagged `p4-s6-a-db`.

## Image

| Field | Value |
|---|---|
| Commit | `256e24eaaccaf6505978473d91130bbadb633e8b` |
| Tag | `0.2.0-256e24e` |
| Index digest (pin this) | `sha256:80f575a8ac253d14fe970ac21e8e274c9ec0a44add6357b991dd234234a6dee2` |
| Full reference | `public.ecr.aws/i6w7o2q3/fyp/wallet-services@sha256:80f575a8ac253d14fe970ac21e8e274c9ec0a44add6357b991dd234234a6dee2` |
| linux/amd64 | `sha256:55f82f0261bd60659cce634e34032c0a69ac13d796dd01b37438ef03391f0c6e` (do not pin) |
| linux/arm64 | `sha256:e16b8634cbf1855455d6950853595b737985de89a106a93a3eaa0894b46d20d3` (do not pin) |

`self-check` on each platform, as reported by the run:

```
amd64: {"apps": {"account": true, "notification": true, "query": true, "transaction": true}, "failed": [], "machine": "x86_64", "migrations": ["001_core.sql", "002_notifications_and_indexes.sql"], "ok": true, "python": "3.13.18", "uvloop_importable": false, "wallet_contract": "0.3.0"}
arm64: {"apps": {"account": true, "notification": true, "query": true, "transaction": true}, "failed": [], "machine": "aarch64", "migrations": ["001_core.sql", "002_notifications_and_indexes.sql"], "ok": true, "python": "3.13.18", "uvloop_importable": false, "wallet_contract": "0.3.0"}
```

Contract guard: the CI run log on `256e24e` printed `contract/ matches contract-v0.3.0` (pasted by the user). Before the push, `git diff --stat contract-v0.3.0 HEAD -- contract/` printed nothing locally and `.github/scripts/contract-guard.sh` printed the same line.

CI loops for step 6: one run, green on the first push. No failed runs (D136 trigger is more than five a day).

`uvloop_importable` is `false` on both platforms, the same as the `0.1.0-b38d8b3` image's CI `self-check` (amd64 and arm64, `docs/checkpoints/p4-s3-d.md:98-99`). No change.

## `useFrozen` finding

- `useFrozen()` returns `!known || running` (`frontend/src/app/runStatus.tsx:55-58`). `running` is L1's `state === "running"` (`runStatus.tsx:46`). It is also true before L1 first answers.
- `useWalletQuery` then sets `enabled: !frozen && ...` and `refetchInterval: frozen ? false : ...` (`frontend/src/app/useWalletQuery.ts:22-23`). Every read and poll stops while a run is active.
- That is SCREENS.md 1.6 by design ("All requests stop except L1"). So during a run the UI does not show balances moving. Meeting 2's need conflicts with the spec, and a spec change request is needed if balances must move during a run. No code was changed.
- Today nothing serves `/api/loadgen/status`. L1 errors, and the UI treats the generator as idle (`runStatus.tsx:44`), so the UI never freezes until the Load Generator serves L1.

## For the infrastructure side

### Environment variables per command

Every command is `wallet-services <command>` in the one image. "Ignored" means the command never reads the variable. Least privilege: set only what a command uses, even where the loader would accept more (CC-106, CC-111). Service hostnames below assume namespace `wallet` and Service names equal to the command, as in the brief's example; the PgBouncer and HAProxy hostnames come from the chart.

| Variable | account | transaction | query | notification | db-init | db-reset | Chart value |
|---|---|---|---|---|---|---|---|
| `WALLET_POOL_HOST` | required | required | required | required | ignored | ignored | PgBouncer Service host |
| `WALLET_POOL_PORT` | required | required | required | required | ignored | ignored | `6432` |
| `WALLET_PORT` | optional | optional | optional | optional | ignored | ignored | `8000` (the default; matches `EXPOSE 8000`) |
| `WALLET_WRITER_PASSWORD` | required | required | do not set | required | required | ignored | Secret |
| `WALLET_READER_PASSWORD` | do not set | do not set | required | do not set | required | ignored | Secret |
| `WALLET_ACCOUNT_URL` | ignored | required | ignored | ignored | ignored | ignored | `http://account.wallet.svc.cluster.local:8000` |
| `WALLET_NOTIFICATION_URL` | ignored | required | ignored | ignored | ignored | ignored | `http://notification.wallet.svc.cluster.local:8000` |
| `WALLET_INIT_HOST` | ignored | ignored | ignored | ignored | required | required | HAProxy Service host (primary) |
| `WALLET_INIT_PORT` | ignored | ignored | ignored | ignored | required | required | `5000` (HAProxy write port) |
| `WALLET_SUPERUSER_PASSWORD` | ignored | ignored | ignored | ignored | required | required | Secret |
| `WALLET_OWNER_PASSWORD` | ignored | ignored | ignored | ignored | required | required | Secret |
| `WALLET_RESET_REPLICAS` | ignored | ignored | ignored | ignored | ignored | required, whole number >= 0, no default | `2` on kind |
| `WALLET_RESET_TIMEOUT_S` | ignored | ignored | ignored | ignored | ignored | optional, >= 1, default `60` | leave unset |

Notes:
- A missing required variable stops the command with exit 1 and a message naming the variable, never its value. `db-init` and `db-reset` also emit `init.failed` or `reset.failed` with `step="settings"`.
- "do not set" means the service reads the variable if present (one loader for all four) but never uses it. Setting it gives the pod a credential it does not need.
- The pool databases are fixed in code: writer pool `wallet_rw` as `wallet_writer`, reader pool `wallet_ro` as `wallet_reader`. PgBouncer must define both.
- `self-check` reads no variables.
- `db-reset` must not run while the Load Generator or any other check uses the cluster.

### Ingress paths

All rules route on paths only; the Host header passes through (`changeOrigin: false` in the Vite proxy, D192). Backend port 8000 for all.

| Path | pathType | Backend |
|---|---|---|
| `/api/status/account` | Exact | account |
| `/api/status/transaction` | Exact | transaction |
| `/api/status/query` | Exact | query |
| `/api/status/notification` | Exact | notification |
| `/api/accounts` | Prefix | account |
| `/api/transfers` | Prefix | transaction |
| `/api/topups` | Prefix | transaction |
| `/api/transactions` | Prefix | transaction |
| `/api/query` | Prefix | query |
| `/api/notifications` | Prefix | notification |

- Nothing for `/internal`. N1 (`POST /internal/notifications`) is called by the Transaction Service inside the cluster only.
- `/api/loadgen/status` (L1) is not served by anything yet. With no rule it answers 404 at the Ingress, which the UI reads as "idle" (see the `useFrozen` finding).
- `/healthz` (never touches the database) and `/metrics/` are not exposed through the Ingress; probes and Prometheus reach the pod directly.

### Scrape path

Scrape `/metrics/` with the trailing slash. `/metrics` is a Starlette mount and answers 307 to `/metrics/`. Labelled series exist at 0 from the first scrape (CC-120).

## Stop 2 fixes (from the stop 2 review)

- **`host()` in GUARD (`b37a460` p4-s6/17, CC-121).** The guard reads `host(inet_server_addr())`, so `query.refused` carries a bare IP. On the dev cluster the old `inet_server_addr()::text` returned `10.244.2.5/32`.
- **N2 in one statement (`5beb32a` p4-s6/18, CC-122).** The page is a CTE and the unread count a scalar subquery `LEFT JOIN`ed to it, so an empty page still returns the count. Plan stays index-driven; no index added.
- **T1 and the same account (`ed01880` p4-s6/19, CC-123).** T1 refuses `from_account_id = to_account_id` with 422 `SAME_ACCOUNT` before any I/O, and `001_core.sql` has `CHECK (from_account_id IS DISTINCT FROM to_account_id)`. `q3-all`, `q3-all-next` and `q6` did not change.
- **Keep-alive guard loop (CC-123).** `test_a_failing_n1_never_breaks_the_next_request_on_the_connection` ran 20 times in one loop: 20 passed.

## Stop 1 follow-ups (from the stop 1 review)

Done in `p4-s6/6` (`320190f`), recorded in `docs/checkpoints/p4-s6-a.md` and CC-110:

- **CC-110 arithmetic.** The reset test dirties seeds 10, 11 and 12 (`DIRTIED_SEEDS`, 3 distinct rows). The assertion is now `accounts_restored >= len(DIRTIED_SEEDS)`, computed in the test, replacing the literal `>= 4` that failed the first run. The clean rerun restored 7: the reset test's 3 plus seeds 20, 21, 30 and 31 left by the step 3 T1 tests (10 and 11 overlap).
- **Test isolation.** No database test after the reset depends on data written before it. `test_services.py` asserts balance deltas and only needs its seed rows to exist with enough balance, which the reset guarantees. Phase B's database tests follow the same rule.
- **Replaced `reset.completed` line.** The stop 1 report now shows the clean rerun (`accounts_restored: 7`, `transactions_removed: 105`, 2 of 2 replicas caught up in 48 ms) and the second run's all-zero line.

## Tests

| Suite | Result |
|---|---|
| Services unit | 340 passed, 33 skipped (database tests) |
| Services with the database | 373 passed |
| Contract | 195 passed |
| Frontend, Node 24.21.0 | typecheck clean; 48 files, 539 tests passed |

## Exit check, application side (brief 7)

1. Services unit tests, contract 195, frontend typecheck and tests under Node 24: pass.
2. Database tests in 5.2, including the reset snapshot match and the 3-replica failure: pass (stop 1, stop 2).
3. `contract/` matches `contract-v0.3.0`: pass. CI's guard printed `contract/ matches contract-v0.3.0` in the `256e24e` run.
4. Workflow green on the step 6 commit: pushed `0.2.0-256e24e` with both platforms; `self-check` passed on each, listing both migrations.
5. Tags: `p4-s6-a-db` and `p4-s6-b-services` pushed. `p4-s6-services` (annotated) is on the `p4-s6/23` commit and still needs pushing.

## For the user

- Push `main` and the tag `p4-s6-services`.
- Open review item: CC-124, read freeze versus Meeting 2 (spec change request).
