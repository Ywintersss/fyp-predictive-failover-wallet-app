# Implementation notes: demo console, package B0 (contract v0.4.0)

Plan: `docs/plans/FYP_Part2_Demo_Console_Phase_Plan.md` v1.0 on `main`, Section 4, as amended by the user's ruling of 7 Dec 2026 (plan v1.1 in the Claude.ai project). Context pass: `docs/checkpoints/demo-context-app.md`. Numbering range for this package: CC-128 to CC-139.

### CC-128 · Decision · DEMO-B0 · 2026-12-07
- **What:** Six error codes for the Experiment Control API in `wallet_contract/errors.py`, in the existing naming style: `DEMO_BUSY` (409, retryable), `DEMO_BAD_KEY` (401), `DEMO_WRONG_PHASE` (409), `DEMO_NOT_RUNNING` (404 on the live route, 409 on abort), `DEMO_BLOCKED` (503, retryable), `DEMO_RATE_LIMITED` (429, retryable). The same six are added to `ERROR_CODES` in `frontend/src/lib/api.ts`; the count test in `frontend/src/lib/api.test.ts:72-73` goes from 10 to 16. Tests: `contract/tests/test_errors.py` (set of codes, 6 parametrised retryable cases), RED first (7 failing).
- **Why:** User's ruling of 7 Dec, item 3: the plan's `DemoError` model is dropped and the demo routes use the shared envelope, so README rule 2 needs no exception.
- **Alternatives:** `DemoError` as in plan v1.0 Section 4.3 (not chosen by the ruling); wrapping `DemoError` inside the envelope (changes the plan's model).
- **Affects:** `contract/wallet_contract/errors.py`, `contract/tests/test_errors.py`, `contract/openapi.json`, `frontend/src/api/schema.d.ts`, `frontend/src/lib/api.ts`, `frontend/src/lib/api.test.ts`
- **Needs review:** No

### CC-129 · Decision · DEMO-B0 · 2026-12-07
- **What:** `RunMode` (`evaluation`, `demo`) and `LoadgenStatus.mode: RunMode | None = None` (plan 4.1, D368). No `model_config` change; extra fields stay ignored. A 0.3.0 payload without `mode` validates with `mode` None. In `openapi.json` the field is not in `required`; the generated type is `mode?: components["schemas"]["RunMode"] | null` (`frontend/src/api/schema.d.ts:514`). Tests: 6 new in `contract/tests/test_models.py`, RED first (collection error on the missing `RunMode`).
- **Why:** Plan 4.1. B1 needs to know `mode` is optional and nullable: the freeze must treat missing, null and unknown values as evaluation.
- **Alternatives:** A required `mode` (an old Load Generator would fail validation wherever L1 is parsed).
- **Affects:** `contract/wallet_contract/models/loadgen.py`, `contract/tests/test_models.py`, `contract/openapi.json`, `frontend/src/api/schema.d.ts`
- **Needs review:** No

### CC-130 · Decision · DEMO-B0 · 2026-12-07
- **What:** New modules `models/live.py`, `models/demo.py`, `models/ghost.py`, field for field as plan 4.2 to 4.4, without `DemoError` (CC-128). Only `DemoStartRequest` forbids extra fields. `ghost.py` imports the shared literals from `demo.py`. A subprocess test shows the three modules import without loading `fastapi` or `wallet_contract.app` (plan 4.5 item 2). Tests: `contract/tests/test_demo_models.py`, 28 tests, RED first (collection error).
- **Why:** Plan 4.2 to 4.4; plan 4.5 item 2.
- **Alternatives:** None considered; the plan fixes the fields.
- **Affects:** `contract/wallet_contract/models/live.py`, `contract/wallet_contract/models/demo.py`, `contract/wallet_contract/models/ghost.py`, `contract/tests/test_demo_models.py`
- **Needs review:** No

### CC-131 · Decision · DEMO-B0 · 2026-12-07
- **What:** Stub routes (501) so the new models reach `openapi.json`: `GET /api/demo/status`, `GET /api/demo/live?after_s=<int>` (optional), `GET /api/demo/auth` (204, no body), `POST /api/demo/runs` (202 `DemoStatus`, body `DemoStartRequest`), `POST /api/demo/runs/current/fault` and `/abort` (202 `DemoStatus`), and `GET /ghosts/{ghost_id}.json` (`GhostRun`, outside `/api`). The four keyed routes take a required `X-Demo-Key` header. Each route documents its codes through `error_responses`: keyed routes 401 `DEMO_BAD_KEY`, 422 `VALIDATION_ERROR`, 429 `DEMO_RATE_LIMITED`, plus 409 `DEMO_BUSY` and 503 `DEMO_BLOCKED` on start, 409 `DEMO_WRONG_PHASE` on fault, 409 `DEMO_NOT_RUNNING` on abort; live 404 `DEMO_NOT_RUNNING` and 422; ghost 422. API version 0.1.0 to 0.2.0 (`contract/README.md:35`). `test_no_number_type_anywhere` becomes `test_no_number_type_outside_the_allowed_fields`: numbers are allowed only on 10 listed fields (`LiveSample.t_s`, `latency_ms`; `Milestone.t_inj_s`; `DemoReport.theta`, `window_s`, `mttr_estimate_s`; `DemoStatus.theta`; `Figure.value`; `GhostMilestone.t_inj_s`; `GhostRun.theta`), and none in `paths`. Tests: 30 new cases in `contract/tests/test_app.py` plus the renamed number test, RED first (32 failing).
- **Why:** Plan 4.5 item 1; user's rulings of 7 Dec (key header required on the four keyed routes, `after_s` optional, ghost stub outside `/api`, number allowlist). The 422s are documented because FastAPI answers 422 for a missing header or a bad parameter, and the spec must not carry its default validation schema (`test_fastapi_default_validation_schema_is_gone`).
- **Alternatives:** Floats as decimal strings, or dropping the number test (user chose the allowlist). No body on the fault and abort 202s (plan 5.2 names no body; `DemoStatus` was chosen so the console can update at once; see Needs review).
- **Affects:** `contract/wallet_contract/app.py`, `contract/tests/test_app.py`, `contract/openapi.json`, `frontend/src/api/schema.d.ts`
- **Needs review:** Yes. The allowlist has 10 fields; the question to the user said 9 (`GhostRun.theta` was missed in the count). The `DemoStatus` body on the fault and abort 202s is not in the plan; A5 must return it or the brief must drop it.

### CC-132 · Decision · DEMO-B0 · 2026-12-07
- **What:** `wallet-contract` 0.4.0 (`contract/pyproject.toml:3`, `contract/uv.lock` by `uv lock`) and the README install example to `contract-v0.4.0`, in the same commit. Annotated tag `contract-v0.4.0` on that commit (`9ab12cb`). `.github/scripts/contract-guard.sh` prints `contract/ matches contract-v0.4.0`. `openapi.json` does not change with the package version.
- **Why:** Plan 4.5 item 3; user's ruling of 7 Dec, item 2: the README change goes in the tagged commit, because any later change under `contract/` would fail the D158 guard.
- **Alternatives:** README in a later commit (fails the guard).
- **Affects:** `contract/pyproject.toml`, `contract/uv.lock`, `contract/README.md`, tag `contract-v0.4.0`
- **Needs review:** No

### CC-133 · Decision · DEMO-B0 · 2026-12-07
- **What:** The services move to the new contract: `services/pyproject.toml:14` `wallet-contract==0.4.0`, services version 0.2.0 to 0.2.1 (`services/pyproject.toml:3`), `services/uv.lock` by `uv lock`, the self-check docstring and check (`services/wallet_services/cli.py:69,82`), its test (`services/tests/unit/test_cli.py:18`, RED first, 4 failing), and the workflow's jq check (`.github/workflows/wallet-services-image.yml:206`). `test_cli.py:51` keeps its deliberately wrong "0.2.0". Local `wallet-services self-check` reports `"wallet_contract": "0.4.0"`, `"ok": true`. The image this builds is not deployed; both clusters keep `0.2.0-256e24e`.
- **Why:** Plan 4.5 item 4: a push that touches `contract/` triggers the services build, whose self-check would refuse 0.4.0 otherwise.
- **Alternatives:** None.
- **Affects:** `services/pyproject.toml`, `services/uv.lock`, `services/wallet_services/cli.py`, `services/tests/unit/test_cli.py`, `.github/workflows/wallet-services-image.yml`
- **Needs review:** No

### CC-134 · Decision · DEMO-B0 · 2026-12-07
- **What:** Working arrangement. The plan and the context pass were committed alone on `main` (`ca0233f docs: demo console phase plan v1.0`, `2cf67f3 demo/0: context pass`). B0 works on branch `demo/b0` in the main checkout, not in a separate worktree. The user's uncommitted `.gitignore` line (`.env.local`) is left as it was. Notes for this package live here, and `IMPLEMENTATION_NOTES.md` gains one row for all `demo-*.md` files; its "Current state" block is left for the user.
- **Why:** User's instructions of 7 Dec ("commit it first, no need for a worktree"; ruling item 4).
- **Alternatives:** The worktree `D:\Projects\FYP\wallet-app-b0` from the prompt.
- **Affects:** `docs/dev-notes/demo-b0.md`, `docs/dev-notes/IMPLEMENTATION_NOTES.md`
- **Needs review:** No

### CC-135 · Decision · DEMO-B0 · 2026-12-07
- **What:** Measurement check (standing rule 8). Nothing in B0 changes a timeout, a retry, pooling, the workload, the Load Generator or the write path. The services change is a dependency pin and a version, and the new image is not deployed.
- **Why:** Standing rule 8.
- **Alternatives:** None.
- **Affects:** None
- **Needs review:** No

### CC-136 · Decision · DEMO-B0 · 2026-12-07
- **What:** Review outcome. The user accepted the stop report (`docs/checkpoints/demo-b0.md`) and deviations 1 to 6, and ruled on the three review points. (1) `fault` and `abort` keep the `DemoStatus` body on their 202; A5 returns it; no contract change. (2) The number allowlist has 10 fields, as built; plan v1.3 will list all 10. (3) A missing `X-Demo-Key` is answered with 422 `VALIDATION_ERROR` in the standard envelope (FastAPI's default for a required header, as the contract documents); a wrong key is 401 `DEMO_BAD_KEY`; only wrong keys count toward the 5-in-60-s lockout. A5's brief carries this. Deviation 1 (no worktree) applied to B0 only; B1, B2 and B3 each use their own worktree.
- **Why:** User's review of 7 Dec. Closes the review items in CC-131.
- **Alternatives:** None; these are rulings.
- **Affects:** None in this repository. A5 (fault and abort bodies, missing and wrong key handling, lockout count); plan v1.3 (allowlist).
- **Needs review:** No
