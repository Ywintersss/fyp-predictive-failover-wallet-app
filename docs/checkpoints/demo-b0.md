# Demo console package B0: contract v0.4.0, stop report

Written 7 Dec 2026. Plan: `docs/plans/FYP_Part2_Demo_Console_Phase_Plan.md` v1.0 on `main`, Section 4, as amended by the user's ruling of 7 Dec (plan v1.1 in the Claude.ai project). Notes: `docs/dev-notes/demo-b0.md` (CC-128 to CC-135).

## 1. State

```
$ git worktree list
D:/Projects/FYP/fyp-predictive-failover-wallet-app  e29116d [demo/b0]
$ git log --oneline -9
e29116d demo-b0/7: dev notes CC-128 to CC-135 and the demo index row
fa31447 demo-b0/6: services pin wallet-contract 0.4.0, version 0.2.1 (CC-133)
9ab12cb demo-b0/5: wallet-contract 0.4.0, README install example (CC-132)
b8f1cd3 demo-b0/4: demo stub routes, ghost route, API version 0.2.0, number allowlist (CC-131)
2e954cd demo-b0/3: live, demo and ghost models (CC-130)
9dedada demo-b0/2: RunMode and optional mode on L1 (CC-129)
a08f994 demo-b0/1: six DEMO_* error codes in the contract and ERROR_CODES (CC-128)
2cf67f3 demo/0: context pass
ca0233f docs: demo console phase plan v1.0
```

- `main` is at `2cf67f3` (two local commits on top of `8d85038`, not pushed). Branch `demo/b0` is `main` plus seven commits. No worktree: the user said to work in the main checkout (CC-134).
- Annotated tag `contract-v0.4.0` on `9ab12cb`. Nothing pushed, nothing merged.
- Uncommitted: the user's `.gitignore` line (`.env.local`), untouched.

## 2. What was built

1. **Error codes** (CC-128). `DEMO_BUSY` (retryable), `DEMO_BAD_KEY`, `DEMO_WRONG_PHASE`, `DEMO_NOT_RUNNING`, `DEMO_BLOCKED` (retryable), `DEMO_RATE_LIMITED` (retryable) in `contract/wallet_contract/errors.py`, and in `ERROR_CODES` in `frontend/src/lib/api.ts`. No `DemoError` model.
2. **L1** (CC-129). `RunMode` and `LoadgenStatus.mode: RunMode | None = None` in `contract/wallet_contract/models/loadgen.py`. No `model_config` change.
3. **Models** (CC-130). `contract/wallet_contract/models/live.py`, `demo.py`, `ghost.py`, field for field as plan 4.2 to 4.4. Only `DemoStartRequest` forbids extras. They import neither FastAPI nor `app.py`.
4. **Stub routes** (CC-131). All answer 501:

| Route | Key | Success | Documented errors |
|---|---|---|---|
| `GET /api/demo/status` | No | 200 `DemoStatus` | 500 |
| `GET /api/demo/live?after_s=<int>` (optional) | No | 200 `LiveFeed` | 404 `DEMO_NOT_RUNNING`, 422, 500 |
| `GET /api/demo/auth` | Yes | 204, no body | 401 `DEMO_BAD_KEY`, 422, 429 `DEMO_RATE_LIMITED`, 500 |
| `POST /api/demo/runs` (body `DemoStartRequest`) | Yes | 202 `DemoStatus` | 401, 409 `DEMO_BUSY`, 422, 429, 503 `DEMO_BLOCKED`, 500 |
| `POST /api/demo/runs/current/fault` | Yes | 202 `DemoStatus` | 401, 409 `DEMO_WRONG_PHASE`, 422, 429, 500 |
| `POST /api/demo/runs/current/abort` | Yes | 202 `DemoStatus` | 401, 409 `DEMO_NOT_RUNNING`, 422, 429, 500 |
| `GET /ghosts/{ghost_id}.json` | No | 200 `GhostRun` | 422, 500 |

   "Key: Yes" means a required `X-Demo-Key` header parameter. Every error uses the shared `ErrorEnvelope`. API version 0.1.0 to 0.2.0.
5. **Release** (CC-132). `wallet-contract` 0.4.0 (`contract/pyproject.toml`, `contract/uv.lock`), README example `contract-v0.4.0`, tag `contract-v0.4.0`.
6. **Services** (CC-133). `wallet-contract==0.4.0`, services version 0.2.1, `services/uv.lock`, self-check (`cli.py:69,82`) and its test (`test_cli.py:18`), workflow jq check (`wallet-services-image.yml:206`).

## 3. Tests and results

At `e29116d`, Node v24.21.0 through `fnm use 24`:

| Check | Before B0 (`8d85038`) | After B0 (`e29116d`) |
|---|---|---|
| `uv --directory contract run --frozen pytest -q` | 195 passed | 267 passed |
| `uv --directory services run --frozen pytest -q -m "not db"` | 340 passed, 33 deselected | 340 passed, 33 deselected |
| `npx vitest run` (frontend) | 48 files, 539 passed | 48 files, 539 passed |
| `npx tsc --noEmit` | clean | clean |
| `npm run build` | built | built |
| `.github/scripts/contract-guard.sh` | matches `contract-v0.3.0` | `contract/ matches contract-v0.4.0` |
| `export_openapi.py` then `git diff --quiet contract/openapi.json` | | no diff |
| `npm run gen:api` then `git diff --quiet src/api/schema.d.ts` | | no diff |
| `wallet-services self-check` | | `"wallet_contract": "0.4.0"`, `"ok": true` |

New contract tests: 6 in `test_errors.py`, 6 in `test_models.py`, 28 in the new `test_demo_models.py`, 30 in `test_app.py` (plus one renamed). Every step was RED first; the failing counts are in each note.

## 4. Deviations

1. **No worktree** (CC-134). Branch `demo/b0` in the main checkout, as the user said.
2. **`DemoError` dropped; six `DEMO_*` codes added** (CC-128). The user's ruling.
3. **Number guard is an allowlist of 10 fields** (CC-131): `LiveSample.t_s`, `LiveSample.latency_ms`, `Milestone.t_inj_s`, `DemoReport.theta`, `DemoReport.window_s`, `DemoReport.mttr_estimate_s`, `DemoStatus.theta`, `Figure.value`, `GhostMilestone.t_inj_s`, `GhostRun.theta`. The question to the user said 9; `GhostRun.theta` was missed in the count. No number appears under `paths`.
4. **Fault and abort return `DemoStatus` with their 202** (CC-131). Plan 5.2 says only "202". Needs review.
5. **422 documented on the keyed routes and the ghost route** (CC-131). FastAPI answers 422 when the required header or a parameter is missing; leaving it undocumented would put FastAPI's default validation schema back into the spec.
6. **`frontend/src/lib/api.test.ts` count 10 to 16**. Outside B0's file list; allowed by the user.

## 5. Facts for the next package

1. **Tag:** `contract-v0.4.0` on `9ab12cb`. Install line: `uv add "wallet-contract @ git+ssh://git@github.com/Ywintersss/fyp-predictive-failover-wallet-app.git@contract-v0.4.0#subdirectory=contract"`. It is not on GitHub until the user pushes it (Section 7).
2. **L1 `mode` is optional and nullable** in the generated type: `mode?: components["schemas"]["RunMode"] | null` (`frontend/src/api/schema.d.ts:514`); `RunMode` is `"evaluation" | "demo"`. B1: missing, null and any other value all mean evaluation.
3. **Imports for A2 and A5:** `from wallet_contract.models.loadgen import LoadgenStatus, RunMode`; `from wallet_contract.models.live import LiveFeed, LiveSample, LiveSecond`; `from wallet_contract.models.demo import DemoStartRequest, DemoStatus, DemoReport, Milestone, DemoArm, DemoScenario, DemoPhase, MilestoneKind`; `from wallet_contract.models.ghost import GhostRun, GhostSecond, GhostMilestone, Figure`. None of these load FastAPI.
4. **Errors for A5:** `from wallet_contract.errors import ErrorCode, make_error`. `make_error(ErrorCode.DEMO_BUSY, "...")` gives the envelope with the right `retryable`. Statuses as in Section 2's table.
5. **Key header:** `X-Demo-Key`. In the generated types it is a required header parameter on the four keyed operations, so B2's client can pass it per call or through middleware.
6. **`after_s`** is optional on `GET /api/demo/live`; without it the API returns every second so far.
7. **Seed accounts for the supervisors (D374)**, from `wallet_contract.seed`:

| n | Name | `seed_account_id(n)` |
|---|---|---|
| 998 | `acct-0998` | `fd2fc20f-ac9a-5319-9f2a-4b1d98c9ad61` |
| 999 | `acct-0999` | `7325bf74-031f-50d2-bace-c613bb68203f` |
| 1000 | `acct-1000` | `584ec786-7bec-5d9a-8f43-9d79694ad5b6` |

8. **Services image:** the push builds `fyp/wallet-services:0.2.1-<sha7>`. It is not to be deployed; both clusters keep `0.2.0-256e24e`.
9. **Ghost files** are served from `frontend/public/ghosts/<ghost_id>.json`; the route exists only to give B3 the `GhostRun` type.

## 6. Requests to other packages

1. **A5:** return `DemoStatus` on the 202s of `fault` and `abort`, or ask for the contract to drop that body (deviation 4). Use the shared envelope with the `DEMO_*` codes, not `DemoError`. Answer a missing `X-Demo-Key` with 422 `VALIDATION_ERROR` as documented, or with 401 `DEMO_BAD_KEY` and say so (the contract documents both on keyed routes).
2. **A2:** the pin moves to 0.4.0 in the places plan Section 7 item 4 lists; `RunMode` is in `wallet_contract.models.loadgen`.
3. **The user:** plan v1.1 should list 10 float fields for the number allowlist, not 9; it should also name the six `DEMO_*` codes and say whether `fault` and `abort` carry a body.

## 7. Push order (the user runs these; D158)

The services build runs only on pushes to `main` that touch `contract/` or `services/`, and its first step needs `contract-v0.4.0` on GitHub. Push the tag first:

```bash
cd /d/Projects/FYP/fyp-predictive-failover-wallet-app
git push origin contract-v0.4.0          # 1. the tag (carries 9ab12cb and its parents)
git switch main
git merge --ff-only demo/b0              # 2. your merge, after accepting this report
git push origin main                     # 3. triggers wallet-services-image
```

`main` also carries `ca0233f` (plan) and `2cf67f3` (context pass), which have not been pushed yet. After step 3, check the workflow run: the guard should print `contract/ matches contract-v0.4.0` and the self-check line should show `"wallet_contract": "0.4.0"` on both platforms.
