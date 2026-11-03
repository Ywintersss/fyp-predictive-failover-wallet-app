# P4-S3 checkpoint: Phase D and exit check (stop 3)

2026-11-04. Brief: `docs/briefs/CC_Brief_P4_S3_Backend.md`. Tag `p4-s3-backend` (annotated) follows once the two pending items in Section 4 are confirmed.

## 1. Summary

The services image is built by CI for `linux/amd64` and `linux/arm64` and pushed to ECR Public as `public.ecr.aws/i6w7o2q3/fyp/wallet-services:0.1.0-b38d8b3`, index digest `sha256:82f320065dc62c44d0d7f1e35926390a4353268eb15dba15ef9acb95560d8d93`. The first CI run failed at the OIDC login, because the token's `sub` did not match the role's trust policy. The user fixed the policy in AWS, and the next run was green. Exit checks 1, 3 and 4 pass. Check 2 passes on the service side, and its PgBouncer `SHOW POOLS` part is waiting on the user. Check 5 is waiting on the user's run log.

**Pin this:**

| Field | Value |
|---|---|
| Image | `public.ecr.aws/i6w7o2q3/fyp/wallet-services` |
| Tag | `0.1.0-b38d8b3` |
| Index digest (for `pin-image.sh`) | `sha256:82f320065dc62c44d0d7f1e35926390a4353268eb15dba15ef9acb95560d8d93` |
| linux/amd64 manifest (do not pin) | `sha256:db1110f77ae25f4995b86b67d0a687b4d2f27a3df3ca0ca2f3252476105930ad` |
| linux/arm64 manifest (do not pin) | `sha256:0202d48fee216277670d441ad27e3d9b759d8dbe5737efbbc0ba922e1fbde599` |

## 2. Environment

| Item | Value |
|---|---|
| Windows dev loop | CPython 3.13.9, uv 0.12.19, asyncpg 0.32.0, `ProactorEventLoop` |
| Image | Python 3.13.18 on Debian trixie (`python:3.13-slim-trixie@sha256:ae14d4ce...85d1`), uv 0.12.19 (`@sha256:04d046b1...f424`) |
| Docker | 29.1.3, buildx v0.30.1-desktop.1, containerd image store on |
| CI | `ubuntu-24.04`, workflow `wallet-services-image`, green run on `b38d8b3` |
| Database | PostgreSQL 17.11 through HAProxy `localhost:5000` and PgBouncer `localhost:6432` |

## 3. What was done

| Item | Commit |
|---|---|
| D1 `.dockerignore` | `9e11489` p4-s3/14 |
| D2 `services/Dockerfile` | `de29527` p4-s3/15 |
| D3 `.github/scripts/contract-guard.sh` | `5163faf` p4-s3/16 |
| D4 `.github/workflows/wallet-services-image.yml` | `9d55fc7` p4-s3/17 |
| D5 Push `main`, `contract-v0.3.0`, `p4-s3-b-db`, `p4-s3-c-services` | `3533a65..9d55fc7` |
| Temporary OIDC claims step (CC-097) | `b38d8b3` p4-s3/18 |
| Temporary step removed, `[skip ci]` (CC-098) | `d444c55` p4-s3/19 |
| Stop 3 report | this commit, p4-s3/20 |

The user gave the go-ahead for the D5 push ("push contract-v0.3.0 in D5") and for both CI fix commits.

## 4. Evidence and exit check

**D1, D2.** Local `docker build --platform linux/amd64 -f services/Dockerfile .` sent `transferring context: 339.98kB`. In the local image: `self-check` passed, the user is `10001:10001`, the entrypoint is `["wallet-services"]` with no `Cmd`, `wallet_contract` and `wallet_services` are copies in `/opt/venv/lib/python3.13/site-packages`, `/src` does not exist, and the size is 53 MB. `wallet-services query` exits 2. `db-init` run from the container through `host.docker.internal:5000` reported zero for every count.

**D3.** In scratch clones the guard printed `contract/ matches contract-v0.3.0` at HEAD and on a services-only commit, failed with a diff stat on an untagged contract change, passed after `contract-v0.3.1`, and failed with `fatal: No names found` (exit 128) in a `--depth 1` clone. The file is mode `100755` with LF endings (`git ls-files --eol -s`).

**D4, D5.** The first run failed with "Not authorized to perform sts:AssumeRoleWithWebIdentity". The temporary step showed the token's `sub` carried the repository name with an `@id` suffix, which the trust policy did not list. The user corrected the policy, and the run on `b38d8b3` was green.

**Exit check.**

| # | Check | Result |
|---|---|---|
| 1 | `db-init` twice: second `init.completed` all zero, B4 snapshot identical | Pass: `test_second_run_changes_nothing` PASSED (2026-11-04 run) |
| 2 | `curl` transfer through both services on Windows, row and balances seen through HAProxy as `wallet_owner`, primary | Pass (output below) |
| 2 | `routing-check.sh pgbouncer`: `SHOW POOLS` lists `wallet_rw` with `wallet_writer` | **Pending: run by the user** |
| 3 | Contract, unit and database tests | Pass: contract `195 passed`; services `160 passed` (147 unit, 13 database); database tests on `ProactorEventLoop` |
| 4 | Index lists both platforms; `self-check` on both | Pass: `imagetools inspect` lists `linux/amd64`, `linux/arm64` (plus two attestation manifests). CI's smoke step passed in the green run; I also ran `self-check` on each platform's own manifest digest (output below) |
| 5 | CI log shows `contract/ matches contract-v0.3.0` | **Pending: the user's run log.** The `test` job is green, and the guard prints that line only on success, so it is expected (inferred) |

Check 2 output:

```
REQUEST: {"id":"338aa974-0f9a-4615-b764-c4d5241e616e","from_account_id":"f6a24d11-19de-56c1-ad66-42e204c421c3","to_account_id":"cd95b0d0-0b69-5b1e-b8ef-4d0cc181b8a1","amount":"40.00","reference":"exit check 2"}
HTTP 201
{"id":"338aa974-...","amount":"40.0000","reference":"exit check 2","from_balance_after":"9960.0000","updated_at":"2026-11-03T17:44:03.857422Z","created_at":"2026-11-03T17:44:03.857422Z", ...}
pg_is_in_recovery False
row: kind transfer, amount 40.0000, currency MYR, from_balance_after 9960.0000, to_balance_after 10040.0000
Seed account 0008  9960.0000  |  Seed account 0009  10040.0000
```

Check 4 output:

```
linux/amd64 sha256:db1110f7...30ad  {"failed": [], "machine": "x86_64",  "migrations": ["001_core.sql"], "ok": true, "python": "3.13.18", "uvloop_importable": false, "wallet_contract": "0.3.0"}
linux/arm64 sha256:0202d48f...e599  {"failed": [], "machine": "aarch64", "migrations": ["001_core.sql"], "ok": true, "python": "3.13.18", "uvloop_importable": false, "wallet_contract": "0.3.0"}
```

## 5. Choices made

1. Image layout and environment (CC-094); base and uv digests (CC-093).
2. `astral-sh/setup-uv` v9.0.0 at `c771a70e`, cache off (CC-095); the only action not reused from the reference.
3. Path triggers instead of the reference's change-filter script, a `test` job before `image`, and an early check for the AWS variables (CC-096).
4. The removal of the temporary step carries `[skip ci]`, so one source tree has one tag (CC-098).

## 6. Deviations

1. **The workflow was not linted locally.** Running `rhysd/actionlint` in Docker was refused by the session's permission check (CC-096). The green run is the evidence that it parses and works.
2. **The final workflow file has not run as committed.** It is byte-identical to `9d55fc7`, and the green run at `b38d8b3` differed only by the temporary claims step. A manual "Run workflow" would prove it, at the cost of a second tag for the same sources.
3. **Reviewed by the author only.** The whole-branch review was a self-review against the brief, because no reviewer subagent was started. It found no critical or important issues. Two minor items are deferred: an upper-case `X-Request-Id` is echoed in canonical lower case (the same UUID), and unmatched paths return Starlette's default 404 body rather than an `ErrorEnvelope`.

Nothing in Phase D changes timeouts, retries or pooling.

## 7. Questions for Claude

1. CC-091 is still open: the asyncpg idle-close default (`max_inactive_connection_lifetime=300`) and the bounded deadlock test.
2. The OIDC `sub` now carries an `@id` suffix on the repository name for this repository. Should the infrastructure repository's trust policies and its own workflows be checked for the same format before step 4?

## 8. Environment variables for the step 4 chart

| Variable | `account` | `transaction` | `db-init` | Source |
|---|---|---|---|---|
| `WALLET_POOL_HOST`, `WALLET_POOL_PORT` | yes | yes | no | PgBouncer Service |
| `WALLET_WRITER_PASSWORD` | yes | yes | yes | Secret `wallet-db-credentials`, key `writer-password` |
| `WALLET_PORT` | optional (image default 8000) | optional (image default 8000) | no | |
| `WALLET_ACCOUNT_URL` | no | yes | no | Account Service base URL |
| `WALLET_INIT_HOST`, `WALLET_INIT_PORT` | no | no | yes | HAProxy write port (never PgBouncer) |
| `WALLET_SUPERUSER_PASSWORD` | no | no | yes | key `superuser-password` (user `postgres`) |
| `WALLET_OWNER_PASSWORD`, `WALLET_READER_PASSWORD` | no | no | yes | keys `owner-password`, `reader-password` |

Commands: `account`, `transaction`, `db-init`, `self-check`. Health: `GET /healthz` (no database). Status: `GET /api/status/account`, `GET /api/status/transaction`. Metrics: `GET /metrics`.

## 9. Notes entries

CC-093 to CC-098 in `docs/dev-notes/p4-s3.md`. Step 3 used CC-078 to CC-098.
