# Demo console context pass: application repository (Part B)

Written 7 Dec 2026 for the "wallet live demo console" context pass, version 1.0, Part B.
Read-only pass. The only file written is this report. It is not committed (see B1).

Where an earlier report already answers a question, this report says "unchanged since <file> Section X".

## 0. Environment and how commands were run

- Windows 11, Git Bash. Repository `D:\Projects\FYP\fyp-predictive-failover-wallet-app`.
- Every Bash call printed an fnm warning first ("We can't find the necessary environment variables to replace the Node version"). It is a shell profile hook and does not stop the commands. Node commands ran after `eval "$(fnm env --shell bash)" && fnm use 24`.
- No docker, kind or kubectl command was run. Nothing in Part B needed one.
- Commands run that write outside tracked files: `npm run build` (writes `frontend/dist/`, which is in `.gitignore`), `vitest run`, `tsc --noEmit`, `uv run --frozen pytest`. `git status --short` was the same before and after.

## B1. Repository state

```
$ git status --short
 M .gitignore
$ git diff .gitignore
+.env.local
$ git worktree list
D:/Projects/FYP/fyp-predictive-failover-wallet-app  8d85038 [main]
$ git log --oneline -10
8d85038 p4-s6/23: stop 3 review, stop 2 fixes, uvloop check, CI guard line (CC-127)
c8efbc5 p4-s6/22: stop 3 report, image 0.2.0-256e24e recorded (CC-126)
256e24e p4-s6/21: wallet-services 0.2.0, self-check reports all four apps (CC-125)
7959e1a p4-s6/20: Vite proxy target from WALLET_API_TARGET, useFrozen reading (CC-124)
ed01880 p4-s6/19: stop 2 rulings, accepted deviations, 20-run keep-alive loop (CC-123)
5beb32a p4-s6/18: N2 page and unread count from one statement (CC-122)
b37a460 p4-s6/17: replica guard reports a bare IP with host() (CC-121)
0a96ad5 p4-s6/16: labelled counters created at 0 at start-up (CC-120)
0af5b73 p4-s6/15: stop 2 report for phase B (CC-119)
1cdbbf5 p4-s6/14: metrics check across all four services (CC-118)
$ git tag --sort=-creatordate | head -10
p4-s6-services
p4-s6-b-services
p4-s6-a-db
p4-s3-backend
p4-s3-c-services
p4-s3-b-db
contract-v0.3.0
p4-s2-contract
contract-v0.2.0
checkpoint-c
```

- `main` HEAD: `8d85038`. One worktree.
- Latest contract tag: `contract-v0.3.0`, an annotated tag on `ddea252` ("p4-s3/2: wallet-contract 0.3.0 with the seed module and the D113 pre-ping rule"), tagged 4 Nov 2026, subject "wallet_contract 0.3.0: seed account IDs (D116, D117); no pool pre-ping (D113)".
- `git diff --stat contract-v0.3.0 HEAD -- contract/` prints nothing: `contract/` at HEAD matches its tag.
- The tree is not clean: `.gitignore` has an uncommitted `.env.local` line (the user's, from before this pass). Under rule 2 the report is left uncommitted. No push, tag or merge.

Test baselines at HEAD (useful for the brief's "before" numbers):

| Suite | Command | Result |
|---|---|---|
| Frontend | `npx vitest run` (Node 24.21.0) | 48 files, 539 passed |
| Frontend typecheck | `npx tsc --noEmit` | clean |
| Contract | `uv --directory contract run --frozen pytest -q` | 195 passed |
| Services unit | `uv --directory services run --frozen pytest -q -m "not db"` | 340 passed, 33 deselected |

## B2. Contract

### B2.1 `LoadgenStatus`

`contract/wallet_contract/models/loadgen.py:8-17`:

```python
class RunState(StrEnum):
    IDLE = "idle"
    RUNNING = "running"

class LoadgenStatus(BaseModel):
    state: RunState
    run_id: str | None
    ends_at: AwareDatetime | None
    checked_at: AwareDatetime
```

- No `model_config`. Pydantic's default is `extra="ignore"`, so an unknown field such as `mode` is dropped silently, not refused. `openapi.json` has no `additionalProperties: false` on `LoadgenStatus` (`contract/openapi.json:332-374`), unlike the request models.
- `run_id` is a plain `str | None` with no pattern. L1 already accepts `demo-...` IDs.
- Route: `contract/wallet_contract/app.py:294-301`, `GET /api/loadgen/status`, stub returns 501.
- Tests: `contract/tests/test_models.py:158-164` (one test: valid `idle`, `paused` refused). `contract/tests/test_app.py:29,119` (route exists, stub 501).
- Generated frontend type: `frontend/src/api/schema.d.ts:510-515`.
- The models that do forbid extras: `accounts.py:17`, `internal.py:16`, `notifications.py:30`, `transactions.py:28,53`, and `events.py:88` (`extra="forbid", frozen=True`).

### B2.2 Run ID pattern

`contract/wallet_contract/events.py:40`:

```python
RUN_ID_PATTERN: Final = r"^r-[0-9]{8}T[0-9]{6}Z-[0-9a-f]{4}$"
```

- `demo-<rest>` does NOT pass. Nor does `r-...` with any prefix change.
- Users of the pattern:
  - `events.py:49` `_RUN_ID_RE`, `events.py:77` `RunId` type, `events.py:99` `EventEnvelope.run_id: RunId | None` (an envelope with a `demo-` run ID fails validation).
  - `events.py:110-119` `new_run_id()` always makes `r-YYYYMMDDTHHMMSSZ-xxxx`.
  - `events.py:122-129` `run_id_from_header()` returns `None` for anything that does not match.
  - `services/wallet_services/context.py:12,78`: the services stamp `run_id_from_header(headers.get(RUN_ID_HEADER))` on every event. With the 0.3.0 pattern, every service event during a demo run would carry `run_id: null`.
- Tests: `contract/tests/test_events.py:25` (`VALID_RUN_ID = "r-20261102T071200Z-a3f9"`), `:46-49` (no `\d` in patterns), `:198-223` (4 `new_run_id` tests), `:226-248` (`run_id_from_header`: None, valid, 6 malformed values parametrised, wrong type).
- The envelope docstring (`events.py:83`) says any change to the envelope's shape raises `schema_version`. Whether widening the run ID pattern counts as a shape change is a decision (see the decisions list).

### B2.3 A type for an acknowledgement's `outcome`

None in this repository. `grep -rn -i "outcome\|timeout\|connection_error"` over `contract/wallet_contract` finds only docstrings (`events.py:4`, `idempotency.py:19`, `models/internal.py:3`). Acknowledgement records belong to the Load Generator (infrastructure repository); the nearest thing here is `ErrorCode` in `contract/wallet_contract/errors.py`. A v0.4.0 outcome type would be new, or lifted from the Load Generator's own code (Part A, A6.3).

### B2.4 Contract release procedure

Unchanged in substance since `p4-s6-context.md` Sections 3.3.1 and 3.8.2. Every step and pin:

1. `contract/pyproject.toml:3` `version = "0.3.0"`: bump to `0.4.0`.
2. `contract/wallet_contract/app.py:38` `version="0.1.0"`: the HTTP API's own version, changed only when a route changes (`contract/README.md:35`). Adding `mode` to L1 or adding demo routes changes `openapi.json`, so this bumps too if the brief follows the README.
3. Models and tests, then `uv run pytest` in `contract/`.
4. `uv run python scripts/export_openapi.py` in `contract/` rewrites `contract/openapi.json` (sorted keys, LF). `contract/tests/test_export.py` fails if the committed file is stale.
5. `npm run gen:api` in `frontend/` (`frontend/package.json:16`, `openapi-typescript ../contract/openapi.json -o src/api/schema.d.ts`). Commit both generated files with the change (root `CLAUDE.md`).
6. A new error code also needs `ERROR_CODES` in `frontend/src/lib/api.ts` or typecheck fails (`contract/CLAUDE.md:16`).
7. Annotated tag `contract-v0.4.0`. A tag is never moved (`contract/README.md:35`).
8. Places that name 0.3.0 and move with it:
   - `services/pyproject.toml:14` `"wallet-contract==0.3.0"` (resolved from `../contract` as editable, `services/pyproject.toml:27-28`).
   - `services/uv.lock:316-318` (`version = "0.3.0"`, `source = { editable = "../contract" }`): re-lock with `uv lock` in `services/`.
   - `services/wallet_services/cli.py:69,82` self-check refuses anything but `"0.3.0"`.
   - `services/tests/unit/test_cli.py:18` asserts `"0.3.0"`.
   - `.github/workflows/wallet-services-image.yml:206` jq check `.wallet_contract == "0.3.0"`.
   - `contract/README.md:32` install example names `contract-v0.3.0`.
   - In the infrastructure repository: the Load Generator's pin (Part A, A6.5).
9. `services/pyproject.toml:3` `version = "0.2.0"`: the image tag is `<version>-<sha7>` (`wallet-services-image.yml:77-89`) and CI refuses to overwrite a tag, so a new services build needs a version bump if the services change.
10. CI guard (D158): `.github/scripts/contract-guard.sh:5-10` runs `git describe --tags --match 'contract-v*' --abbrev=0` and fails if `git diff --quiet "$tag" HEAD -- contract/` finds a difference. It runs as the first step of the `test` job (`wallet-services-image.yml:60-61`) with `fetch-depth: 0`. The workflow only triggers on pushes to `main` that touch `services/**`, `contract/**`, `.dockerignore`, the workflow or the guard (`:19-28`). So the contract tag must exist before the push that includes the contract change, or the image build fails.
11. There is no frontend CI. Frontend changes trigger nothing.

### B2.5 Where new modules go, and how the tests are organised

- Models live in `contract/wallet_contract/models/` (`accounts.py`, `internal.py`, `loadgen.py`, `notifications.py`, `query.py`, `status.py`, `transactions.py`). `models/__init__.py` is empty; imports are by module path (`app.py:17-29`). New `models/demo.py`, `models/live.py`, `models/ghost.py` fit there.
- Only models used by a route in `app.py` reach `openapi.json`. The frontend can only get generated types (standing rule 4) for models that a stub route in `app.py` returns. Demo, live and ghost models therefore need stub routes in `app.py` even though the control pod serves them.
- Standard-library-plus-pydantic modules that must not import FastAPI sit at the package root (`events.py`, `seed.py`, `money.py`; D112). If the control pod or the Load Generator imports the live-feed models without FastAPI, the models must not import from `app.py`.
- Tests: flat `contract/tests/`, one file per area (`test_app.py` routes, `test_models.py` models, `test_events.py` envelope and IDs, `test_export.py` openapi freshness, `test_openapi_valid.py` spec validity, plus `test_errors.py`, `test_idempotency.py`, `test_internal.py`, `test_money.py`, `test_seed.py`). `test_app.py:29` lists every route; a new route goes in that list.

## B3. The read freeze

### B3.1 The gate and its guard tests

The gate is not one line. There are three hooks and eight direct readers of `running`.

- `frontend/src/app/runStatus.tsx:55-58` `useFrozen()`: `return !known || running;`.
- `frontend/src/app/useWalletQuery.ts:17-26`: every read; `enabled: !frozen && ...`, `refetchInterval: frozen ? false : ...` (lines 22-23).
- `frontend/src/outcome/useMoneyRequest.ts:43,57,95`: writes and "Check status" refuse while frozen.
- `frontend/src/app/runStatus.tsx:61-65` `useFreezeReason()`: the disabled reason, from `running`.
- Direct reads of `running` from `useRunStatus()`, used for the run banner and the "Paused during experiment run" marks:
  `app/Shell.tsx:17,20` (RunLockBanner), `app/balances.tsx:89`, `pages/ActivityPage.tsx:38`, `pages/HomePage.tsx:56,116`, `pages/NotificationsPage.tsx:37`, `pages/StatusPage.tsx:37,75`.

The D32 and D46 numbers are not in this repository (`grep -rn "D32\|D46" docs frontend` finds nothing). They are in the Claude.ai project's register. The guard tests that enforce the freeze here:

- `frontend/src/test/guards.test.ts:54-57` (CC-044): `useQuery(` only in `app/useWalletQuery.ts` and `app/runStatus.tsx`.
- `guards.test.ts:64-91` (CC-054): any request call (`REQUEST_CALL`, line 65) must be in `REQUEST_DEFINITIONS` (line 67: `lib/api.ts`, `app/queries.ts`, `app/runStatus.tsx`) or `FREEZE_CHECKED` (lines 69-85, 15 modules).
- `guards.test.ts:93-96` (CC-054): every `FREEZE_CHECKED` module calls `useFrozen`, `useFreezeReason` or `useWalletQuery`.

So 3 guard tests. Behaviour tests: `frontend/src/app/runStatus.test.tsx`, 5 tests (only L1 while running; controls disabled with reason; only L1 before L1 answers; failing L1 counts as idle; refetch exactly once when the run ends). The `run-active` scenario appears in 13 files (`app/balances.test.tsx`, `app/runStatus.test.tsx`, `mocks/scenarios.test.ts`, 7 page tests, `test/acceptance.test.tsx`, plus `mocks/handlers.ts` and `mocks/scenarios.ts`).

### B3.2 How L1 is polled and how `running` is decided

- `frontend/src/app/runStatus.tsx:30-50` `RunStatusProvider`: `useQuery` on `queryKeys.loadgen()` with `readLoadgen` (`app/queries.ts:42`), `refetchInterval: runStatusMs`, `refetchIntervalInBackground: true`, `meta: { tracksConnection: false }`.
- Interval: `frontend/src/app/AppConfig.tsx:6`, `runStatusMs: 5000` (SCREENS.md 1.5, never paused). Mounted in `app/AppProviders.tsx:26`.
- No retries: `frontend/src/lib/queryClient.ts:19-20`. 5 s timeout on every request: `frontend/src/lib/api.ts:6,30-32`.
- Decision (`runStatus.tsx:41-47`): pending gives `known: false` (frozen); error gives `running: false, reachable: false` (not frozen, SCREENS.md 1.6); success gives `running: status.state === "running"`.

### B3.3 What changes for "freeze unless running in demo mode"

First, a wording problem in the pass brief. Section 0 item 2 reads "The wallet freezes unless a run is `running` with `mode` `demo`". Read literally, the wallet would be frozen while idle. The intended rule is presumably: frozen while L1 is unknown, or while `state` is `running` and `mode` is not `demo` (a missing `mode` counts as evaluation). This report assumes that.

Second, `frontend/SCREENS.md` 1.6 (lines 67-80) defines the freeze ("When L1 reports `running`: all requests stop except L1") and ends "the wallet is not used during measurement". SCREENS.md is a spec file (standing rule 7), so the change needs a spec change request before code.

Smallest change: decide once in `RunStatusProvider`. Add `mode` to `RunStatus` and make `running` (or a new `frozen` field) mean "an evaluation run is in progress". Then `useFrozen`, `useFreezeReason`, the banner and the eight `running` readers follow without edits. If instead `running` keeps meaning "any run", all eight readers plus `useFrozen` and `useFreezeReason` need touching, and the demo needs its own banner text.

Frontend comparison must be strict: `mode === "demo"` unfreezes; `"evaluation"`, missing, or any unknown string freezes. That keeps an old Load Generator (no `mode`) safe.

Tests that change: none of the existing five in `runStatus.test.tsx` should change, because `run-active` keeps meaning an evaluation run. `mocks/handlers.ts:158-169` L1 mock gains `mode`. New tests needed:

1. `running` + `mode: "demo"`: reads and writes go out; no run-lock banner (or a demo banner, if the brief wants one).
2. `running` + `mode: "evaluation"`: frozen exactly as today.
3. `running` with `mode` missing: frozen.
4. `running` with an unknown `mode` string: frozen.
5. Switching from demo to evaluation mid-session freezes at the next L1 answer.
6. A new mock scenario (for example `demo-active`) in `mocks/scenarios.ts:4` and its test in `mocks/scenarios.test.ts`.

## B4. Routing, build and hosting

### B4.1 Router

- `frontend/src/App.tsx:6` `createBrowserRouter(routes)`; routes are a `RouteObject[]` in `frontend/src/routes.tsx:20-54`.
- All pages are children of a pathless error-boundary route under `<Shell />` (`routes.tsx:21-41`). `RequireAccount` wraps pages that need an active account; `status` and `accounts/new` do not.
- A `/demo` route sits next to `status` (`routes.tsx:36`) as `{ path: "demo", element: <DemoPage /> }`, without `RequireAccount`, if it should keep the shell and nav. If it should be full-screen (for the video), it goes beside the `/dev/components` entry at the top level (`routes.tsx:42-53`).
- Nav links: `frontend/src/app/MainNav.tsx:5-8` (Home, Activity, Notifications, Status).
- The dev-only components page is dropped from production by an `import.meta.env.DEV` ternary (`routes.tsx:18`). Same pattern if `/demo` should exist only in some builds.

### B4.2 Proxy, base URL, build

- `frontend/vite.proxy.ts:13-27`: dev server only. `WALLET_API_TARGET` (D192), default `http://localhost:8000`, must be http(s); `changeOrigin: false`; off in mock mode. Read in `frontend/vite.config.ts:10-17` with `loadEnv(mode, cwd, "WALLET_")`, never exposed to the bundle.
- `frontend/.env.local` exists (untracked, gitignored by the uncommitted `.gitignore` line) and sets `WALLET_API_TARGET` (value not printed; its comment says it points at a local stack on 8088).
- Production base URL: `frontend/src/lib/api.ts:42` `createApiClient({ baseUrl = "" ... })`. Every request is a relative `/api/...` path to the page's own origin. There is no build-time API base variable. A same-origin rewrite of `/api/*` therefore needs no code change.
- `npm run build` (`package.json:12`, `tsc --noEmit && vite build`) works today under Node 24.21.0: 2097 modules, `dist/assets/index-*.js` 450.21 kB (137.57 kB gzip), built in 2.90 s. Output folder `frontend/dist/`. One warning: Vite 8's native config loader does not support the extensionless `import "./vite.proxy"` (`vite.config.ts:4`); not an error today.
- MSW is dropped from a normal bundle (`frontend/src/main.tsx:15`); `public/mockServiceWorker.js` is still copied into `dist/`.

### B4.3 Hosting config

- None. No `vercel.json`, `netlify.toml`, `_redirects` or similar anywhere in the repository. No doc mentions Vercel. The `vercel` CLI is not installed on this machine (`command -v vercel`: nothing). `cloudflared` is not installed on Windows either.
- What a `vercel.json` would need, from the code:
  1. A rewrite of `/api/(.*)` to the cluster origin.
  2. A catch-all rewrite to `/index.html` after it, because `createBrowserRouter` uses real paths (`/activity/:id`, `/demo`); a reload on a deep link would 404 without it.
  3. Root directory `frontend`, build `npm run build`, output `dist`.
  4. Node 24: `engines.node` is `">=24.15.0 <25"` (`package.json:7`) and `.npmrc` has `engine-strict=true`; the Vercel project's Node version must be 24.x or `npm ci` refuses.
- The origin changes every EKS session. Options are in the decisions list. Not verified in this pass (no Vercel docs consulted, no CLI): whether `vercel.json` destinations can read an environment variable, Vercel's timeout on proxied external rewrites, and whether a streamed response (SSE) passes through an external rewrite unbuffered. The brief should have these checked before it fixes the feed transport.

### B4.4 `crypto.randomUUID()`, `localStorage`, `sessionStorage`

App code:

| Use | File:line |
|---|---|
| `crypto.randomUUID()` new transfer/top-up ID | `frontend/src/outcome/useMoneyRequest.ts:123` |
| `crypto.randomUUID()` new account ID | `frontend/src/pages/OpenAccountPage.tsx:68` |
| `crypto.randomUUID()` mock rows | `frontend/src/mocks/db.ts:183,246` |
| Storage wrapper (try/catch, warns) | `frontend/src/lib/storage.ts:3-25` |
| `localStorage` `vl-active-account` | `frontend/src/app/activeAccount.tsx:10,17,29` |
| `localStorage` `vl-theme` (direct, own try/catch) | `frontend/src/lib/theme.ts:6,15,26` |
| `sessionStorage` `vl-session-attempts` | `frontend/src/outcome/sessionAttempts.ts:18,41,66` |
| `sessionStorage` `vl-mock-scenario` | `frontend/src/mocks/scenarios.ts:7,24,32` |

Test-only: `src/test/renderApp.tsx:48`, `src/test/setup.ts:14-15` (clears both stores), and 8 test files.

`crypto.randomUUID()` exists only in a secure context (HTTPS or localhost). Vercel and a Cloudflare tunnel are HTTPS, so fine; plain `http://<lb-hostname>` opened directly in a browser would break Send, Top up and Open account.

### B4.5 Node and npm

- Shell default: `node --version` v25.2.1, `npm --version` 11.6.2. Outside `engines` (`>=24.15.0 <25`).
- `fnm list`: `v24.21.0 default`, `system`. Under `fnm use 24`: Node v24.21.0, npm 11.19.0. Inside `engines`.
- `.nvmrc` (root): `24`. `frontend/.npmrc`: `save-exact=true`, `engine-strict=true`.

## B5. Mock mode

- MSW 2.15.0 (`package.json:38`). Browser: `npm run dev:mock` (`vite --mode mock`, `vite.config.ts:13-16`) or `VITE_API_MOCK=true`; `main.tsx:15-25` starts the worker before render; `src/mocks/browser.ts:7-10` uses `setupWorker(...createHandlers(createMockDb(), { scenario: readScenario }))`, `onUnhandledRequest: "bypass"`.
- Handlers: `src/mocks/handlers.ts` (186 lines). L1 mock at `handlers.ts:158-169`: `run-active` gives `state: "running"`, `run_id: "run-mock-001"` (does not match D110; fine because L1's `run_id` has no pattern), `ends_at` now + 10 min (`RUN_MS`, line 18).
- State: `src/mocks/db.ts` (345 lines, in-memory, money in `BigInt` sen). Scenarios: `src/mocks/scenarios.ts:4` (8 scenarios), chosen in the dev toolbar, saved in `sessionStorage`, read on every request.
- Tests: `src/test/server.ts` runs the same handlers under `msw/node` and logs every request (`requests`, `resetRequestLog`), which is how the freeze tests assert "nothing but L1".
- Guard: MSW may be imported only by `mocks/`, `test/` and test files (`guards.test.ts:59-62`).
- For the demo: MSW 2.15.0 exports `http`, `ws` and `sse` (`node_modules/msw/lib/core/index.d.ts:3,6,8`), so a polled JSON feed, a WebSocket feed or an SSE feed can all be mocked. Needed: handlers for the control API (start, inject, abort, status) with a small state machine that walks the console phases on a timer, a live-feed handler producing per-second ok/failed counts and recent requests, a ghost-data fixture (or a static JSON file), and a scenario (`demo-active`) whose L1 returns `mode: "demo"`. The mock db's balances should move when the mock injects failed transfers only if the console shows balances; otherwise the feed can be synthetic.

## B6. Building blocks for the console

Violet Ledger components in `frontend/src/components/` (export names from each file):

| Group | Components |
|---|---|
| actions | `Button` (+ `buttonClasses`), `IconButton`, `ThemeToggle` |
| data | `AmountText`, `Avatar`, `BalanceCard`, `Card`, `DataTable`, `DescriptionList`, `IdText`, `StatusBadge`, `Timestamp` |
| disclosure | `Accordion`, `Dialog`, `DropdownMenu`, `Popover`, `Tabs`, `Tooltip` |
| failover | `ConnectionLostBanner`, `DebugDetails`, `ErrorBoundaryPage`, `RunLockBanner`, `UnknownOutcome` |
| feedback | `EmptyState`, `InlineAlert`, `ServiceHealthPanel`, `Skeleton`, `Spinner`, `Toast` (`ToastProvider`, `useToast`) |
| forms | `AccountPicker`, `AmountInput`, `Checkbox`, `Field`, `Radio`, `SegmentedControl`, `Select`, `Switch`, `TextInput` |
| layout | `AppShell`, `Divider`, `PageHeader`, `Pagination` |

Useful for the console:

- Banners: `InlineAlert` with variants `info | success | warning | danger` (`components/feedback/InlineAlert.tsx:5-11`); `RunLockBanner` (`components/failover/RunLockBanner.tsx:5-21`, text fixed to an evaluation run).
- Arm picker: `SegmentedControl` or `Radio`. Phase buttons: `Button`.
- Status chips: `StatusBadge` has a closed set of kinds (`sent, received, topup, failed, unknown, not_sent, completed`, `components/data/StatusBadge.tsx:4-14`); console phases would need new kinds or a sibling component.
- Recent requests table: `DataTable`. Report numbers: `DescriptionList`, `Card`. Service health: `ServiceHealthPanel` (already used on `/status`).
- No timeline or step-list component. No chart component.
- No chart library installed (`ls node_modules | grep -i "chart|recharts|d3|visx|nivo|uplot|victory"` finds nothing). `lucide-react` 1.48.0 is the only icon/graphics dependency. A chart library is a new dependency (standing rule 6: log entry first). An inline SVG chart needs none.
- Design constraints a chart must meet: semantic tokens only, no raw hex outside `tokens.css`, no `dark:` variants (`guards.test.ts:24-30`), never colour alone (`StatusBadge.tsx:16`, DESIGN.md 7.4), no `Number(`/`parseFloat(` anywhere in `src` (`guards.test.ts:36-38`). The last one matters: per-second counts arriving as JSON numbers can be used directly, but any parsing of numeric strings must avoid `Number(`.

## B7. Anything else

Surprises for the application brief:

1. The console's own requests break the current guard model. During an evaluation run the wallet sends nothing but L1. The console needs the control API status (to show "blocked") and possibly the live feed while an evaluation run is in progress. Those calls must be exempt like L1: either listed in `REQUEST_DEFINITIONS` (`guards.test.ts:67`) with their own `useQuery` allowed in the CC-044 list (`guards.test.ts:55`), or gated so they stop during evaluation runs. Either way, the guard tests change and the decision should be in the brief.
2. The 5 s timeout middleware (`lib/api.ts:30-32`) wraps every request made through the generated client. A long-lived SSE or WebSocket feed cannot go through it; it would be aborted at 5 s. A 1 s poll of a JSON endpoint fits the existing client and rule 3 unchanged.
3. Demo-mode service events lose their run ID unless the services move to a contract whose run ID pattern accepts `demo-`. That means a services image rebuild with the version bumps listed in B2.4 item 8, and a new pin in the infrastructure repository.
4. There is no authentication anywhere in the frontend or the API client. A demo key is new. It must not be a `VITE_` variable (that ends up in the bundle). The storage wrapper `lib/storage.ts` already handles refused storage.
5. `SCREENS.md` and `DESIGN.md` are spec files. The freeze change (SCREENS.md 1.6), a new `/demo` screen and any new component (chart, phase chip, step list) need spec change requests first.
6. Node: a plain shell here runs Node 25.2.1 and every Bash call prints an fnm warning. Builds and tests must run after `eval "$(fnm env --shell bash)"` and `fnm use 24`, as in earlier sessions.
7. No frontend CI exists; a broken frontend only shows up locally or on Vercel.

Estimates for Session B (hours, one developer, TDD as the repository practises it):

| Part | Hours | Note |
|---|---|---|
| Contract v0.4.0: `mode`, run ID pattern, `demo.py`, `live.py`, `ghost.py`, stub routes, tests, export, gen, tag, services pin bumps | 6 to 8 | includes `uv lock`, self-check, CI line, README |
| Freeze change and its tests | 3 to 4 | if decided in `RunStatusProvider` |
| Console route and phase state machine | 8 to 10 | 8 phases, abort, one-shot fault button |
| The two feeds (control status, live counts) | 4 to 6 | polled JSON; more for SSE or WebSocket |
| Ghost overlay | 6 to 8 | inline SVG; less with a chart library, plus its log entry |
| Report panel | 3 to 4 | |
| Demo key handling | 2 to 3 | |
| Vercel config | 2 to 4 | more if the changing origin needs a generated config or a proxy function |
| Mocks and tests | 6 to 8 | control API state machine, feed, ghost fixture, guard updates |
| Total | 40 to 55 | excluding spec change requests and checkpoint reports |

## Facts the brief must not get wrong

1. `RUN_ID_PATTERN` is `^r-[0-9]{8}T[0-9]{6}Z-[0-9a-f]{4}$` (`contract/wallet_contract/events.py:40`). `demo-...` fails it, `EventEnvelope` refuses it, and `run_id_from_header` turns it into `None` in every service event (`services/wallet_services/context.py:78`).
2. `LoadgenStatus` has no `model_config`; extra fields are ignored, not forbidden. `run_id` there has no pattern (`models/loadgen.py:13-17`).
3. The latest contract tag is `contract-v0.3.0` on `ddea252`; `contract/` at HEAD matches it. 0.3.0 is pinned in six places in this repository (B2.4 item 8).
4. The freeze is decided in `RunStatusProvider` (`app/runStatus.tsx:41-47`), but `running` is read directly in eight places besides `useFrozen` and `useFreezeReason` (B3.1).
5. L1 polls every 5 s and never pauses (`AppConfig.tsx:6`, `runStatus.tsx:33-39`). A failing L1 counts as idle.
6. Every UI request has a fixed 5 s abort (`lib/api.ts:6,30-32`) and no retries (`lib/queryClient.ts:19-20`).
7. The production bundle calls relative `/api/...` paths (`lib/api.ts:42`, `baseUrl = ""`). A same-origin rewrite needs no code change; an SPA fallback to `index.html` is also needed.
8. No hosting config, no `vercel` CLI and no `cloudflared` on this machine.
9. No chart library and no timeline component exist. A chart library is a new dependency needing a log entry first.
10. `SCREENS.md` 1.6 defines the freeze and is read-only for Claude Code; changing it is a spec change request.
11. Node must be 24.x (`engines`, `engine-strict=true`); the shell default here is 25.2.1.
12. Baselines: frontend 539 tests in 48 files, contract 195, services unit 340.

## Decisions the brief has to make

1. **The freeze rule's wording.** Options: (a) frozen iff L1 unknown, or `running` with `mode` not `"demo"`; (b) the literal Section 0 wording, which also freezes while idle. Evidence: `runStatus.tsx:55-58` freezes only on unknown or running today; (b) would stop the wallet working between runs. This report assumes (a).
2. **Where the demo flag is decided.** Options: (a) in `RunStatusProvider`, changing what `running` means (one edit, the eight readers follow); (b) a new `demo` field and edits to every reader. Evidence: B3.1 list.
3. **Demo run ID shape.** Options: (a) widen `RUN_ID_PATTERN` to accept `demo-` (contract change to the envelope; check whether it raises `schema_version`, `events.py:83`; services rebuild needed to stamp it); (b) keep `r-...` IDs for demo runs and rely on `mode` and the output folder to tell them apart (no envelope change, services untouched); (c) a `demo-` ID on L1 and the folder only, with service events carrying `null`. Evidence: B2.2.
4. **How `mode` is declared.** Options: (a) `mode: RunMode = RunMode.EVALUATION` with a default (old producers stay valid; check the generated TypeScript marks it optional so the frontend must handle missing); (b) required (`mode` always sent; an old Load Generator then fails validation wherever the model is parsed); (c) `RunMode | None`. Evidence: `models/loadgen.py:13-17`, no `extra="forbid"`.
5. **Whether `LoadgenStatus` gains `extra="forbid"`.** It matches the other models but makes a newer producer break an older consumer. Evidence: B2.1.
6. **Live feed transport.** Options: (a) 1 s JSON poll through the generated client (fits the 5 s timeout and no-retry rules, mockable with `http`); (b) SSE (needs a separate path outside `timeoutMiddleware`, unverified through a Vercel external rewrite); (c) WebSocket (same plus Vercel rewrites may not carry it). Evidence: `lib/api.ts:30-32`, MSW `sse`/`ws` exports, B4.3 unverified items.
7. **How the console's requests relate to the freeze guards.** Options: (a) exempt them like L1 (add to `REQUEST_DEFINITIONS` and the CC-044 allow list); (b) gate them and accept that the console shows nothing during an evaluation run. Evidence: `guards.test.ts:54-96`.
8. **Changing cluster origin for Vercel.** Options: (a) edit `vercel.json` and redeploy each EKS session (simple; a commit or a local deploy per session); (b) a stable hostname in front of the cluster (a Cloudflare named tunnel on a domain the user controls; quick tunnels get a new random name each start); (c) a Vercel function that proxies `/api/*` to an origin read from an environment variable (env changes still need a redeploy; adds a proxy layer whose timeout and retry behaviour must be checked against rules 2 and 3); (d) the browser calls the cluster directly with a build-time base URL (needs CORS on the cluster, and ends the same-origin assumption in `lib/api.ts:42`). Evidence: B4.2, B4.3.
9. **Demo key.** Options: (a) typed in by the presenter and kept in `sessionStorage` through `lib/storage.ts`, sent as a header by a client middleware; (b) injected server-side by a Vercel function so it never reaches the browser; (c) no key, relying on the closed menu and one-run-at-a-time in the control pod. Evidence: no auth exists anywhere in the frontend; `VITE_` variables end up in the bundle.
10. **Chart.** Options: (a) inline SVG with tokens (no dependency); (b) a pinned chart library with a log entry (faster to build, must pass the token and hex guards). Evidence: B6.
11. **`/demo` placement.** Options: (a) inside the shell beside `/status` (nav, banners, theme toggle); (b) top-level full-screen like `/dev/components`; (c) present only in a demo build through an env ternary. Evidence: `routes.tsx:18,20-54`.
12. **Contract API version.** Whether `app.py:38` (`version="0.1.0"`) bumps with the new routes, per `contract/README.md:35`. Evidence: B2.4 item 2.
