# Stop report: demo console package R0 (contract v0.6.0, recommend arm)

Date: 2026-12-12. Prompt: R0 in `claude/CC_Prompts_Demo_Recommend.md` v1.0 (D608 to D611), with the user's rulings of 12 Dec on the conflict list. Branch `demo/r0` in worktree `D:\Projects\FYP\wallet-app-r0`, from `main` at `2564162`. Dev notes: `docs/dev-notes/demo-r0.md`, CC-200 to CC-203.

## 1. State at the start

- `git worktree list`: only `D:/Projects/FYP/fyp-predictive-failover-wallet-app` on `main` at `2564162`. Untracked there: `docs/plans/CC_Prompts_Demo_Recommend.md` (not committed by R0).
- Contract on `main`: 0.5.0. Tag `contract-v0.5.0` exists (on `0225678`).
- The HTTP API's own version in `app.py`: 0.2.0 (0.5.0 did not change it).
- Number guard (`NUMBER_FIELDS_ALLOWED`, `contract/tests/test_app.py`): 10 fields.
- CI: one workflow, `.github/workflows/wallet-services-image.yml`, on push to `main` with paths `services/**`, `contract/**`, `.dockerignore`, the workflow file and `.github/scripts/contract-guard.sh`. It runs the contract guard, the contract tests and the services unit tests, then builds `fyp/wallet-services` for amd64 and arm64 and pushes it to ECR Public. It deploys nothing (CI never edits values files, D73).
- Local `main` equals `origin/main` (0 ahead, 0 behind, as of the last fetch on 9 Dec).

## 2. What was built

| Commit | What |
|---|---|
| `2e77c1e` demo-r0/1 | `models/demo.py`: `DemoArm` + `recommend`; `MilestoneKind` + `recommended` (last); `RecommendationState`; `Recommendation`; `DemoDecisionRequest` (`extra="forbid"`); `recommendation: Recommendation \| None = None` on `DemoStatus` and `DemoReport`; `DemoReport.theta` comment (CC-200) |
| `b7650eb` demo-r0/2 | Stub route `POST /api/demo/runs/current/decision` (501), keyed, body `DemoDecisionRequest`, 202 `DemoStatus`, 401/409/422/429; API version 0.2.0 to 0.3.0; number guard 10 to 12 (CC-201) |
| `fc76257` demo-r0/3 | wallet-contract 0.6.0 (`pyproject.toml`, `uv.lock`), `openapi.json` regenerated, README install example `contract-v0.6.0` (CC-202). Annotated tag `contract-v0.6.0` here |
| `4d0c83a` demo-r0/4 | Dev notes CC-200 to CC-203 |
| demo-r0/5 | This stop report |

No other model changed and no `model_config` changed elsewhere. No error code added. Nothing under `frontend/` or `services/` touched. The index row in `docs/dev-notes/IMPLEMENTATION_NOTES.md` already covers `demo-*.md` files, so it was not changed.

## 3. Tests

| Suite | Before (main) | After (demo/r0) |
|---|---|---|
| `contract`, `uv run --frozen pytest -q` | 267 passed | 306 passed |
| of which `tests/test_demo_models.py` | 28 | 55 |
| of which `tests/test_app.py` | 52 | 64 |
| every other contract test file | 187 | 187 (unchanged) |

Number guard: 10 fields before, 12 after (`(Recommendation, score)`, `(Recommendation, theta)`).

New cases cover: `Recommendation` valid for each of the five states (`too_late` with `offered_at` and `deadline` null); `switchover` values `ok`, `failed`, null; unknown `state` and `switchover` refused; naive datetimes refused on all four datetime fields; `DemoDecisionRequest` accepts `approve` and `decline`, refuses other values, an empty body and an extra field; `DemoStartRequest` accepts `recommend`; a v0.4.0 `DemoStatus` and `DemoReport` payload without `recommendation` validates (null); both carry a recommendation; the `_ghost()` fixture validates for both existing arms; the closed lists (`DemoArm`, `MilestoneKind` with `recommended` last, `RecommendationState`); the module rule names `DemoStartRequest` and `DemoDecisionRequest`; the new route in `EXPECTED_OPERATIONS` and `KEYED_DEMO_ROUTES`, its documented codes and answer set (202, 401, 409, 422, 429, 500), its body schema with `additionalProperties: false`, 501 for both valid decisions, 422 envelope for bad bodies and for a missing key; API version 0.3.0. TDD: each step ran RED first (collection error; then 16 failing).

Guard check: `git diff --quiet contract-v0.6.0 HEAD -- contract/` passes and `git describe --tags --match 'contract-v*' --abbrev=0` gives `contract-v0.6.0`.

Ghost files, checked once by hand (ruling 3), against the v0.6.0 `GhostRun` from the worktree's package:

| File | Result |
|---|---|
| `slow-recovers-proactive.json` | valid (sha256 `0428e28f8caa...`) |
| `slow-recovers-reactive.json` | valid (sha256 `e51317aefdde...`) |
| `slow-then-crash-proactive.json` | valid (sha256 `6c9d3bd9568f...`) |
| `slow-then-crash-reactive.json` | valid (sha256 `47856458c561...`) |

Not run: the services unit tests. `services/` is unchanged and still pinned to `contract-v0.5.0`, so CI runs them as on the last push.

## 4. Deviations

None from the prompt as amended by the rulings. The rulings applied: push with `--atomic` (1); the unused services build accepted (2); ghost files checked by hand, fixture test only (3); the extras rule widened to two models (4); no validators on `Recommendation` (5); ownership as listed (6); no npm (7).

## 5. Commands for the user, in order

Run in `D:\Projects\FYP\fyp-predictive-failover-wallet-app` (the checkout on `main`):

```
git merge --ff-only demo/r0
git push --atomic origin main contract-v0.6.0
```

The push carries the five `demo-r0/*` commits and no other commit (local `main` was equal to `origin/main` at the start; recheck with `git log --oneline origin/main..main` before pushing). The tag and `main` must arrive together: the contract guard fails the CI run if `main` reaches GitHub before `contract-v0.6.0`. Then commit the SCREENS addendum (Section 1 of the prompts file) and tell R1 `TAG PUSHED`.

What CI runs on that push: `wallet-services-image.yml` (path `contract/**`). Job `test`: contract guard (passes with the tag present), contract tests (306), services unit tests. Job `image`: builds and pushes `public.ecr.aws/i6w7o2q3/fyp/wallet-services:0.2.2-<sha7>`, where `<sha7>` is the first 7 characters of the pushed `main` HEAD; after `--ff-only` that is the demo-r0/5 commit (`git rev-parse --short=7 demo/r0`). That image is the same services code on contract 0.5.0, unused, and nothing pins it (ruling 2). The tag push alone triggers nothing. Vercel's git integration may also build the production domain from the new `main`; `frontend/` is unchanged, so the build would be identical.

## 6. Facts for the next package

For R2:
- Generated spec: `contract/openapi.json` (OpenAPI path `/api/demo/runs/current/decision`, method `post`).
- After `npm run gen:api`, new schemas: `components["schemas"]["Recommendation"]`, `components["schemas"]["DemoDecisionRequest"]`. Widened: `DemoStartRequest.arm`, `DemoReport.arm`, `DemoStatus.arm`, `GhostRun.arm` (add `"recommend"`); `Milestone.kind` and `GhostMilestone.kind` (add `"recommended"`). `DemoStatus.recommendation` and `DemoReport.recommendation` are optional and nullable (not in `required`), so existing fixtures and literals keep typechecking. No new error code, so `ERROR_CODES` in `frontend/src/lib/api.ts` is untouched.
- Files that stop typechecking (searched read-only on `main` `2564162`, nothing changed):
  - `frontend/src/demo/report.ts:40` `ARM_LABEL: Record<DemoArm, string>` lacks `recommend`.
  - `frontend/src/demo/phases.ts:22` `MILESTONE_LABEL: Record<MilestoneKind, string>` lacks `recommended`.
  - `frontend/src/components/demo/milestoneLabels.ts:7` `MILESTONE_SHORT_LABEL: Record<MilestoneKind, string>` lacks `recommended`.
- Files that keep typechecking but whose behaviour assumes two arms or eleven kinds:
  - `frontend/src/demo/report.ts:41` `otherArm` maps any non-reactive arm, `recommend` included, to `reactive` (D610 wants the reactive ghost for recommend, so the result is right but by accident).
  - `frontend/src/demo/LiveChartCard.tsx:24,35` and `frontend/src/demo/ReportCard.tsx:32` use `otherArm`; `ReportCard.tsx:33` labels any non-proactive arm "control plane logging only".
  - `frontend/src/components/demo/placement.ts:10` `ghostId(scenario, arm)` would form `slow-then-crash-recommend`, a ghost file that does not exist (D610: no new ghost files).
  - `frontend/src/demo/ControlsCard.tsx:33` arm options (two entries; `satisfies` still holds).
  - `frontend/src/mocks/demoHandlers.ts:38` `ARMS`, and lines 50, 112, 149 (outcome, `act`, `theta` by arm).
  - `frontend/src/components/demo/index.test.ts:22-35` asserts `MILESTONE_SHORT_LABEL` has exactly the 11 kinds.
- The decision route's path literal `"/api/demo/runs/current/decision"` appears nowhere in `frontend/src` today. The D396 checks in `frontend/src/test/guards.test.ts` (lines 112 to 165) name only X1 and X2 (`FREEZE_EXEMPT_ROUTES`, line 112); `demo/client.ts` is on `REQUEST_DEFINITIONS` (line 67), and check c (line 151) requires a freeze gate in every module with a value import of `demo/client`, whatever routes it defines. So an X8 added to `client.ts` (`COMMAND_PATHS` line 93, `switch` line 106) is covered by check c and should not need a `guards.test.ts` change. Read-only reading; R2 confirms.

For R1 Part C: pin `contract-v0.6.0`. Imports: `from wallet_contract.models.demo import DemoDecisionRequest, Recommendation, RecommendationState`. `Recommendation` has no cross-field validators, so demo-run.sh's lines must keep each state's shape themselves.

## 7. Requests to other packages

None.

## Addendum 1, 2026-12-12: services CI failure after the push

What happened: the push of `main` with `contract-v0.6.0` ran `wallet-services-image.yml`. Its `test` job failed: 4 failed, 339 passed in the services unit tests (`tests/unit/test_cli.py`: the self-check reported `"failed": ["wallet_contract"]` with `"wallet_contract": "0.6.0"`). The `image` job did not run, so no image was built or pushed, and nothing deployed changed.

Cause: Section 3 ("Not run: the services unit tests ... still pinned to `contract-v0.5.0`") and Section 5 ("the same services code on contract 0.5.0") were wrong. `services/pyproject.toml` takes `wallet-contract` from `../contract` by path, so the services always run the contract in the repository, and the self-check is hard-coded to one version.

Fix, on `main` at the user's instruction (no branch): `6dd6bbd` demo-r0/6. `wallet-contract==0.6.0`, services 0.2.3, `uv.lock`, self-check and test 0.6.0, workflow `jq` line 0.6.0 (CC-204).

Local run of CI's test steps after the fix:

| Step | Result |
|---|---|
| `.github/scripts/contract-guard.sh` | `contract/ matches contract-v0.6.0` |
| `contract`: `uv run --frozen pytest -q` | 306 passed |
| `services`: `uv run --frozen pytest -q -m "not db"` | 343 passed, 34 deselected |

Commands for the user, in `D:\Projects\FYP\fyp-predictive-failover-wallet-app`:

```
git log --oneline origin/main..main
git push origin main
```

The push carries `0f05662` (SCREENS addendum), `6dd6bbd` and the commit with this addendum; `demo/r2` is not merged yet and can be merged with `--ff-only` after this push or before it. The tag `contract-v0.6.0` is already on GitHub and does not move (the guard checks `contract/` only, which is unchanged). CI then runs the `test` job and, if it passes, builds `fyp/wallet-services:0.2.3-<sha7>` (`<sha7>` of the pushed `main` HEAD). Nothing pins that image; kind and EKS keep `0.2.2-a0f3b25`.

For the register: D611's "Wallet services stay on 0.5.0" is true of the deployed image only; the services source now builds with contract 0.6.0.
