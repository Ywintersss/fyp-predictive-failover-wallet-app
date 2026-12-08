# Implementation notes: demo console, package B1 (freeze change, demo-run banner, Vercel config)

Plan: `docs/plans/FYP_Part2_Demo_Console_Phase_Plan.md` v1.4 on `main` (`ff1dce3`), Sections 11.2 and 11.3. Spec: `frontend/SCREENS.md` 1.5, 1.6, 2.3 and 3, `frontend/DESIGN.md` 10.7, as changed on `demo/spec` (D376). Brief: B1 v1.0, with the user's rulings of 8 Dec on C1 to C6 and on the guard question. Numbering range for this package: CC-140 to CC-149.

### CC-140 · Decision · DEMO-B1 · 2026-12-08
- **What:** `RunStatusProvider` decides the L1 table of SCREENS.md 1.6 in one place. `running` now means an evaluation run is in progress: `state` `running` and `mode` not exactly `"demo"`. A new `demoRunning` field is true for `state` `running` and `mode` exactly `"demo"`. The two are never true together. Before the first answer both are false and `known` is false (frozen); a failed L1 gives both false (idle). `useFrozen`, `useFreezeReason` and the eight direct readers of `running` are unchanged. Tests in `frontend/src/app/runStatus.test.tsx`: the five existing tests unchanged; the L1 table row by row (no answer yet, idle, running and demo, running with evaluation, null, missing and `"Demo"`, failed request) through a probe; running and demo lets reads out with no run-lock banner; running with evaluation, missing and `"rehearsal"` freezes exactly as today; a switch from demo to evaluation freezes at the next L1 answer. RED first: 10 failing (no `demoRunning`, and a demo run froze). The three "frozen as today" cases passed before the change, as they should: they guard existing behaviour.
- **Why:** Plan 11.2 item 1, D368, D376 point 1. Item 1 of the brief: before the change, (a) before the first L1 answer the wallet was frozen (`known: false`, `runStatus.tsx:42` and `:55-58`), and (b) a failed L1 counted as idle (`runStatus.tsx:44`). Both already matched the spec; only `mode` was ignored.
- **Alternatives:** Keep `running` as "any run" and edit every reader (context pass B3.3, option b).
- **Affects:** `frontend/src/app/runStatus.tsx`, `frontend/src/app/runStatus.test.tsx`
- **Needs review:** No. Deviation candidate under standing rule 8, see CC-147.

### CC-141 · Decision · DEMO-B1 · 2026-12-08
- **What:** Mock scenario `demo-active` (ninth, last in `SCENARIOS`), described as "The Load Generator reports a demo run in progress." Under it the L1 mock answers `running` with `mode: "demo"`. `run-active` still sends no `mode`, as an older Load Generator would, so it keeps meaning an evaluation run; a test now asserts that. Tests in `frontend/src/mocks/scenarios.test.ts`: the list test goes from eight to nine; one new test for `demo-active`. RED first: 2 failing.
- **Why:** SCREENS.md 2.3, plan 11.2 item 2. No `/api/demo` handlers: those are B2's (`frontend/src/mocks/demoHandlers.ts`).
- **Alternatives:** `run-active` sending `mode: "evaluation"` (would stop exercising the missing-`mode` path in every page test that uses `run-active`).
- **Affects:** `frontend/src/mocks/scenarios.ts`, `frontend/src/mocks/handlers.ts`, `frontend/src/mocks/scenarios.test.ts`
- **Needs review:** No

### CC-142 · Decision · DEMO-B1 · 2026-12-08
- **What:** `DemoRunBanner` in `frontend/src/components/failover/DemoRunBanner.tsx`: an info banner with the same tokens and layout as `RunLockBanner` (`bg-info-bg text-info-fg`, `max-w-table`), icon `FlaskConical` from the existing `lucide-react`, text "A demo run is in progress. Transfers may fail or time out while the fault is on." and the link "Open the demo console" to `/demo`. The link keeps the banner's colour, underlined, because an accent link on the info surface is not a pair the tokens define. One insertion point in `Banners` in `frontend/src/app/Shell.tsx`: shown when `demoRunning` and `pathname !== "/demo"`, between run-lock and connection-lost. Tests in the new `frontend/src/components/failover/DemoRunBanner.test.tsx`: shown with its link; shown on `/activity`, `/status` and `/accounts/new`; not on `/demo` (tested by path, the route is B2's and falls through to the not-found page here); not while idle; never with the run-lock banner; above the connection-lost banner. RED first: 5 failing (the "not shown" cases passed before the banner existed, as they should).
- **Why:** SCREENS.md 3, DESIGN.md 10.7, D376 point 3, plan 11.2 item 4.
- **Alternatives:** A link in `text-accent-text` like the in-page links (contrast on `info-bg` unchecked).
- **Affects:** `frontend/src/components/failover/DemoRunBanner.tsx`, `frontend/src/components/failover/DemoRunBanner.test.tsx`, `frontend/src/app/Shell.tsx`
- **Needs review:** No. The banner is not added to the dev components page (`frontend/src/dev/ComponentsPage.tsx`, not B1's).

### CC-143 · Decision · DEMO-B1 · 2026-12-08
- **What:** `frontend/src/demo/accounts.ts` exports `type DemoAccount = { n: 998 | 999 | 1000; label: string; id: string }` (all readonly) and `DEMO_ACCOUNTS: readonly DemoAccount[]`, in order 998, 999, 1000, labels "Account 998", "Account 999", "Account 1000". IDs checked against `wallet_contract.seed.seed_account_id(n)` in this worktree: all three match.
- **Why:** Plan 11.2 item 5, D374.
- **Alternatives:** None; the brief fixes the values.
- **Affects:** `frontend/src/demo/accounts.ts`
- **Needs review:** No. No test: constants only, covered by typecheck.

### CC-144 · Decision · DEMO-B1 · 2026-12-08
- **What:** `frontend/vercel.json` with the brief's three rewrites, in order: `/api/demo/:path*` to `https://fyp-control.shawncloud.dev/api/demo/:path*`, `/api/:path*` to `https://fyp-api.shawncloud.dev/api/:path*`, `/(.*)` to `/index.html`. Nothing at the repository root. The build fits: `npm run build` writes `dist/index.html` and `dist/assets/*` (Vercel's Vite defaults, root `frontend`); static files are served before rewrites, so only unknown paths reach the SPA fallback. Node 24 comes from `engines` (`>=24.15.0 <25`, `frontend/package.json:7`) with `engine-strict=true`.
- **Why:** Plan 11.3, ruling C4: Vercel reads `vercel.json` from the project's root directory, which is `frontend`.
- **Alternatives:** Repository root with root directory `.` and build settings in the file (changes the fixed content).
- **Affects:** `frontend/vercel.json`
- **Needs review:** Yes, at I1: nothing here was checked against Vercel (no Vercel call, no CLI). Deviation candidate under standing rule 8, see CC-147.

### CC-145 · Decision · DEMO-B1 · 2026-12-08
- **What:** Guard changes in `frontend/src/test/guards.test.ts`. Line 55 (CC-044 `useQuery` allow list) adds `demo/useDemoQuery.ts`. Line 67 (`REQUEST_DEFINITIONS`) adds `demo/useDemoQuery.ts` and `demo/client.ts`. Line 85 (`FREEZE_CHECKED`) adds `demo/useLane.ts`. The freeze-gate test (lines 106-109) skips a listed demo file only while it is absent and `pages/DemoPage.tsx` is absent. New block "X1 and X2 are the only demo requests exempt from the read freeze (SCREENS.md 1.5, 1.6)", lines 136-161, with checks a to d (see the stop report). Each check was shown to fail on a temporary fixture (a bad `useDemoQuery.ts`, a module naming `/api/demo/live`, a module importing `./client` with no gate, and `DemoPage.tsx` with the other demo files missing); a type-only fixture (`import type` and `import { type X }`) was not flagged. Fixtures removed. Runtime test in `frontend/src/app/runStatus.test.tsx`: under `run-active`, a stand-in that polls X1 and X2 with plain `useQuery` sends at least 3 of each in 300 ms while nothing but L1 and the two demo routes goes out. It proves the shell side only and passed on its first run, because it characterises the existing mechanism (a query outside `useWalletQuery` is not frozen).
- **Why:** SCREENS.md 1.5 and 1.6 item 1, plan 11.2 item 3, rulings C2 and the guard ruling of 8 Dec. `REQUEST_CALL` cannot see a call to a client function, so check c keeps X3 to X7 behind a freeze gate.
- **Alternatives:** A directory-wide exemption for `demo/` (refused in C2); a path rule in `connection.ts` (refused in C3).
- **Affects:** `frontend/src/test/guards.test.ts`, `frontend/src/app/runStatus.test.tsx`
- **Needs review:** No

### CC-146 · Deviation · DEMO-B1 · 2026-12-08
- **What:** `frontend/src/dev/DevToolbar.test.tsx:6,11`: "eight" to "nine" scenarios and `toHaveLength(8)` to `9`. Outside B1's file list. The whole suite showed it failing after CC-141; at that step only `src/mocks` had been run.
- **Why:** A direct result of `demo-active` in the owned `scenarios.ts`; the same kind of change as the `scenarios.test.ts` count granted under C1.
- **Alternatives:** Leave the suite red and ask (the gate is the whole suite).
- **Affects:** `frontend/src/dev/DevToolbar.test.tsx`
- **Needs review:** Yes. Revert-safe if the user rules otherwise.

### CC-147 · Deviation candidate · DEMO-B1 · 2026-12-08
- **What:** Two changes touch what standing rule 8 names. (1) The read freeze (CC-140) is the wallet's side of "the wallet is not used during measurement". Evaluation runs still freeze: `mode` `evaluation`, null, missing and any other value all freeze, and the five original tests pass unchanged. (2) `frontend/vercel.json` (CC-144) puts Vercel's proxy between the browser and the cluster in the hosted wallet. Its timeout and whether it ever retries an external rewrite were not checked (no Vercel docs or calls in this package). The UI's own 5 s timeout and `retry: false` are unchanged.
- **Why:** Standing rule 8 (timeouts, retries, anything on the write path).
- **Alternatives:** None.
- **Affects:** `frontend/src/app/runStatus.tsx`, `frontend/vercel.json`
- **Needs review:** Yes. Flag in the next checkpoint report; check (2) during I1.

### CC-148 · Decision · DEMO-B1 · 2026-12-08
- **What:** No lint step. `frontend/package.json` has no lint script and the frontend has no ESLint, Biome or Prettier config. The gate is `npx tsc --noEmit` and the whole `npx vitest run` (which carries the guard tests), plus `npm run build`.
- **Why:** Ruling C5: skip lint, do not add one.
- **Alternatives:** Adding a linter (a new dependency, refused).
- **Affects:** None
- **Needs review:** No
