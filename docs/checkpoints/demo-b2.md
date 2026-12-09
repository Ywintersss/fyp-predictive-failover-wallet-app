# Demo console package B2: the /demo page, stop report

Written 9 Dec 2026. Plan: `docs/plans/FYP_Part2_Demo_Console_Phase_Plan.md` v1.4, Sections 4.3, 5.2, 5.3, 11.4, 13 and 14. Brief: B2 v1.0, with the user's rulings 1 to 4 and A to G (8 Dec), rulings 1 to 9 on the first stop (8 Dec) and the update of 9 Dec. Notes: `docs/dev-notes/demo-b2.md` (CC-160 to CC-179).

## 1. State

- Worktree `D:\Projects\FYP\wallet-app-b2`, branch `demo/b2`. Not pushed, not merged anywhere.
- `main` merged in by the user: `7891082 Merge main into demo/b2`, then `0945cea merge fix: demoRunning in frontend/src/demo/ControlsCard.test.tsx RunStatus mock`. `demo/b1` and `demo/b3` (tip `a052b2f`, demo-b3/11) are both in `HEAD`.
- Commits, oldest first:

| Commit | Step |
|---|---|
| `bebdbad` | demo-b2/1: demo client, alert table and key store |
| `7c4e99e` | demo-b2/2: useDemoQuery and the X1 and X2 polls |
| `b88bc62` | demo-b2/3: dev proxy /api/demo to WALLET_DEMO_TARGET |
| `a487da6` | demo-b2/4: mock demo run and its registration in the browser worker |
| `ed3e8ff` | demo-b2/5: controls card, key field, enable table and countdown |
| `3d99700` | demo-b2/6: phase step list and milestone list |
| `5ee615c` | demo-b2/7: your transfers lane, kept out of /activity |
| `db7994e` | demo-b2/8: report card with live estimate and evaluation columns |
| `0a31487` | demo-b2/9: /demo page, route, Demo nav entry, /status note; read freeze gates X3 to X6 and the lane |
| `02e1119` | demo-b2/10: dev notes CC-160 to CC-175 |
| `10448c5` | demo-b2/11: X1 and X2 only in useDemoQuery.ts, X7 in client.ts, client importers read the freeze |
| `4e4ab00` | demo-b2/12: run-active test: X1 and X2 go out through useDemoQuery, no wallet read does |
| `f8fc192` | demo-b2/13: milestone list numbered by position, every milestone kept, as B3's dots are |
| `f724369` | demo-b2/14: mock seed accounts 998, 999 and 1000 for the lane |
| `f203a5d` | demo-b2/15: blocked reason line points to the alert below (CC-172 erratum) |
| `63dfdce` | demo-b2/16: dev notes CC-176 and CC-177, CC-162 to CC-175 updated |
| `019155b` | demo-b2/17: B3's phase, end reason and run outcome chips |
| `2069cf8` | demo-b2/18: report label-to-row table from C1's four ghost files |
| `a70b542` | demo-b2/19: live chart card with Compare with and X7, recent requests, report ghosts and the lane on /demo |
| `d2199d5` | demo-b2/20: mock seed rows take their IDs from demo/accounts.ts |
| `ca60c3a` | demo-b2/21: dev notes CC-178 and CC-179, CC-169, CC-170, CC-174 and CC-175 updated |

- Untracked: `frontend/tsconfig.tsbuildinfo`, left by a `tsc -b` run during this package. Not committed, not deleted.

## 2. What was built

Brief items 1 to 13, all in `frontend/`:

| Item | Files |
|---|---|
| 1 Client | `src/demo/client.ts` (X3 to X7, `ghostQuery`), `src/demo/alerts.ts`, `src/demo/keyStore.ts`, `src/demo/types.ts` |
| 2 Polls | `src/demo/useDemoQuery.ts` (X1, X2, `useDemoStatus`, `useLiveFeed`), `src/demo/polls.ts` (pure merge state), `src/demo/config.ts` |
| 3 Controls card | `src/demo/ControlsCard.tsx`, `src/demo/KeyField.tsx`, `src/demo/controls.ts` |
| 4 Phase list | `src/demo/PhaseCard.tsx` (with `PhaseChip`, `EndReasonChip`), `src/demo/phases.ts`, `src/demo/useNow.ts` |
| 5 Milestones | `MilestoneList` in `PhaseCard.tsx`, numbered by position (CC-176) |
| 6 Live chart card | `src/demo/LiveChartCard.tsx`, `src/demo/useGhostRun.ts` |
| 7 Lane | `src/demo/LaneCard.tsx`, `src/demo/useLane.ts`, `src/demo/laneStore.ts` |
| 8 Report card | `src/demo/ReportCard.tsx` (with `RunOutcomeChip`), `src/demo/report.ts` (`FIGURE_ROW`, CC-179) |
| 9 Recent requests | "Recent requests" card in `src/pages/DemoPage.tsx`, B3's `RecentRequestsTable` |
| 10 States table | `ControlsCard.tsx`, `PhaseCard.tsx`, `DemoPage.tsx` |
| 11 Shell | `src/pages/DemoPage.tsx`, `src/routes.tsx` (route), `src/app/MainNav.tsx` (Demo link), `src/pages/StatusPage.tsx:86` and `src/pages/StatusPage.test.tsx:22` (ruling E) |
| 12 Mock mode | `src/mocks/demoHandlers.ts`, `src/mocks/browser.ts` (lines 3 and 9), `src/mocks/fixtures.ts` (three seed rows) |
| 13 Tests | see Section 3 |

Dev proxy (ruling A): `frontend/vite.proxy.ts`, `frontend/vite.proxy.test.ts`, `frontend/vite.config.ts`, `frontend/vite.config.test.ts`.

## 3. Tests and results

Node 24 through fnm. After the merge of 9 Dec:

| Run | Typecheck | Files | Tests |
|---|---|---|---|
| After `npm ci`, before steps 17 to 20 | `tsc -b` clean | 67 passed | 778 passed |
| Final code, run 1 | `tsc -b` clean | 67 passed | 792 passed |
| Final code, run 2 | `npm run typecheck` clean | 67 passed | 792 passed |

`npm run build`: built, no errors. No timeouts in any of the three runs (CC-174).

B1's guard block in `src/test/guards.test.ts`, "X1 and X2 are the only demo requests exempt from the read freeze (SCREENS.md 1.5, 1.6)": checks a, b, c and d all passed. CC-044 and both CC-054 tests passed.

B1's runtime request (ruling 8): `src/pages/DemoPage.test.tsx`, "X1 and X2 go out through the real useDemoQuery and no wallet read does". The full app renders on `/demo` under `run-active` with an active account. X1, X2 and L1 each go out at least twice; the request log holds nothing else from the first render on, so no wallet read and no X7 (`/ghosts/`) request leaves. Passed in all three runs.

Grep checks for ruling 1e (on the final code, `frontend/src`):

| Check | Result |
|---|---|
| Files naming `/api/demo/status` or `/api/demo/live`, outside `*.test.*`, `mocks/`, `*.d.ts` | `demo/useDemoQuery.ts` only |
| Request-call lines in `useDemoQuery.ts` | lines 22, 27, 28; each names `/api/demo/status` or `/api/demo/live` on the same line as `runRead(` and `.GET(` |
| `useQuery(`, `.GET(`, `runRead(`, `fetch(` in `demo/polls.ts` | none |
| Hooks, `useQuery`, `setInterval`, `setTimeout`, X1 or X2 path in `demo/client.ts` | none |
| Value importers of `demo/client` and their freeze gate | `demo/ControlsCard.tsx`: `useFreezeReason`; `demo/KeyField.tsx`: `useFrozen`; `demo/useGhostRun.ts`: `useWalletQuery` |

`WALLET_DEMO_TARGET` bundle check (ruling 4): `WALLET_DEMO_TARGET=http://b2-dummy-demo-target.invalid:9 npm run build`, then a search of `frontend/dist/`:

| Search | Files found |
|---|---|
| `b2-dummy-demo-target` | 0 |
| `WALLET_DEMO_TARGET` | 0 |
| `WALLET_` | 0 |

`frontend/vite.config.ts` diff (commit `b88bc62`, lines 4, 12, 16, 18):

```diff
-import { apiProxy, resolveApiTarget } from "./vite.proxy";
+import { apiProxy, demoProxyNote, demoProxyNotePlugin, resolveApiTarget, resolveDemoTarget } from "./vite.proxy";
@@
   const apiTarget = resolveApiTarget(serverEnv.WALLET_API_TARGET);
+  const demoTarget = resolveDemoTarget(serverEnv.WALLET_DEMO_TARGET);
@@
-    plugins: [react(), tailwindcss()],
+    plugins: [react(), tailwindcss(), demoProxyNotePlugin(demoProxyNote(mockMode || env.VITE_API_MOCK === "true", demoTarget))],
@@
-    server: { proxy: apiProxy(mockMode || env.VITE_API_MOCK === "true", apiTarget) },
+    server: { proxy: apiProxy(mockMode || env.VITE_API_MOCK === "true", apiTarget, demoTarget) },
```

Test-first record (CC-175):

| Step | RED observed | Deliberate break, then restored |
|---|---|---|
| 1 to 4, 6, 7, 8, 9 (freeze change) | yes | |
| 5 control logic | no | Inject fault condition flipped: `logic` 1 of 18 and `ControlsCard` 2 of 18 failed. Start ignoring contact: `logic` 1 of 18 and `ControlsCard` 1 of 18 failed |
| 9 page | no | `PhaseCard` dropped: `DemoPage` 4 of 5 failed. Lost-contact alert dropped: `DemoPage` 1 of 5 failed |
| 11, 13, 15, 17, 18 | yes | |
| 19 page tests | no | Ghost refetched; held data shown for any run; same-arm ghost not passed. Each made its test fail |

No broken state was committed.

## 4. Deviations

| Item | Deviation | Note |
|---|---|---|
| `vite.config.ts` | four lines outside ruling A | granted after the fact (ruling 4), CC-164 |
| `StatusPage.tsx:86`, `StatusPage.test.tsx:22` | description changed to "Checks pause during evaluation runs and continue during demo runs. Use Grafana to watch a run." | ruling E |
| `mocks/browser.ts` lines 3 and 9 | demo handlers registered | ruling 2 |
| `mocks/fixtures.ts` | three seed rows from `DEMO_ACCOUNTS`, RM 10,000.00 each | ruling 2 of 8 Dec, CC-169 |
| `ControlsCard` | scenario and arm choice held by the page (`choice`, `onChoice`) | CC-178 |
| Milestone list | every milestone kept, numbered; one-per-kind rule dropped | ruling 7, CC-176 |
| Key | no key middleware; the key is a per-call header param of X3 to X6 | CC-160, CC-177 |
| Copy not given by the spec | CC-166 lines; "Compare with" options "{Arm}, recorded run (other arm)" and "(same arm)"; "The recorded run could not be loaded. Reload the page to try again."; card titles "Recent requests" | CC-166, CC-178 |
| X7 and the CC-054 regex | the request line is in `client.ts` (`ghostQuery`); B1's regex does not match `ghostQuery(api, id)` in `useGhostRun.ts`, which is held by B1's check c and the runtime test | CC-178 |

Nothing on the measured path changed. No new dependency.

## 5. Facts for the next package

1. **Run locally against the real API.** `npm run dev` in `frontend/`. The dev server proxies `/api/demo` to `WALLET_DEMO_TARGET` (server-only, no `VITE_` prefix, http or https, `changeOrigin: true`), ahead of `/api` to `WALLET_API_TARGET` (default `http://localhost:8000`, `changeOrigin: false`). With `WALLET_DEMO_TARGET` unset, `/api/demo` goes to the wallet API target and the dev server logs once at start: "WALLET_DEMO_TARGET is not set: /api/demo goes to the wallet API target." `/ghosts/<ghost_id>.json` is not proxied: Vite serves it from `frontend/public/ghosts/`. The key is entered on the page and kept in `sessionStorage` under `vl-demo-key`.
2. **Mock mode.** `npm run dev:mock`. Mock key: `demo`. Compressed timing: preparing 2 s, warming_up 4 s, fault deadline 30 s after `fault_ready`, press to injection 1.5 s, observing 8 s, reporting 2 s, resetting 3 s. Five wrong keys in 60 s lock every keyed route for 60 s (429). The `slow`, `timeout` and `network-error` scenarios apply. The ghost files are served by Vite (the worker bypasses them).
3. **What the page shows at each phase** (top to bottom: controls, run phases, Transfers per second, Your transfers, Report, Recent requests):

| Phase | Controls | Run phases | Chart and recent requests | Report |
|---|---|---|---|---|
| X1 not answered yet | all disabled, "Connecting to the control API." | skeleton and "Connecting to the control API" | recorded run only, "Start a run to see live traffic." | none |
| `idle`, no earlier run | Start enabled with a key | chip "No run", no step current, "No run in progress" | recorded run only | none |
| `idle`, after a run | as above | "Last run: {end reason chip}" and X1's message; milestones of the last run | the last run's seconds and samples stay | kept until the next Start, when X1 carries one |
| `preparing` | Start disabled "A run is in progress."; Abort enabled; scenario and arm show X1's run | step 1 current with elapsed time | empty: held data is shown only for X1's `run_id`, which is null here | none |
| `warming_up` | Inject fault "Inject fault opens after warm-up." | step 2 current | X2 every second; "0 is now until the fault reaches the primary." | none |
| `fault_armed` | Inject fault enabled; "Inject the fault by {time} or the run stops by itself ({n} s left)" | step 3 current | as above | none |
| `observing` | Inject fault "The fault has been injected."; Abort enabled | step 4 current; numbered milestones with seconds from injection | seconds aligned at injection; recent requests in seconds from fault | none |
| `reporting` | Abort enabled | step 5 current | as above; a 404 `DEMO_NOT_RUNNING` keeps the held data | appears when X1 carries the report |
| `resetting` | Abort disabled "The cluster is resetting." | step 6 current | held data stays | stays |
| `blocked` | Start disabled "The cluster is blocked. See the alert below." | chip "Blocked"; danger alert with X1's message and "The console checks again every 30 s." in place of the steps | recorded run only | none |
| X1 failing | Start and Inject fault disabled "Lost contact with the control API."; Abort as the last phase allowed | last state kept; warning "Lost contact with the control API. Showing the last state received." above the controls | last state kept | kept |
| Evaluation run (`running`) | all disabled "An evaluation run is in progress."; Check key disabled | X1 continues | X2 continues; X7 frozen (recorded run shows as loading) | X7 frozen |

4. **Not tested against a live API:** X1 to X6 against the real control API or its tunnel; the `/api/demo` proxy entry against a real target (tested only as config); the real X1 shape at idle after a run (the page assumes X1 keeps the last `run_id` and milestones, as the mock does, CC-178); late milestones read through `kubectl exec`; the lane's T1, Q2 and T3 against the real wallet during a run; the ghost files served by Vercel; the 5 s timeout on real POSTs.
5. **Labels:** `FIGURE_ROW` matches C1's labels exactly. Relabelled ghost files need it updated; a test fails if a mapped label is missing from every file (CC-179).

## 6. Requests to other packages

None.

## Follow-up 1 (9 Dec 2026): idle message

### State

- Brief: B2 follow-up 1, the idle message after a completed run (D605). Work date 10 Dec 2026.
- Base commit: `16a841c` on `main`. By the user's instruction the work was done directly on `main`: no `demo/b2-f1` branch and no worktree. `git worktree list` at the start: one entry, `D:/Projects/FYP/fyp-predictive-failover-wallet-app` on `main`.
- Commits: `demo-b2/23` (`000fdef`, code and tests), `demo-b2/24` (`42f8503`, dev note CC-183), `demo-b2/25` (this report). Nothing pushed.
- No docker or kind command was run. Node v24.21.0 through fnm.

### SCREENS errata

- The user's commit `5bf4562` ("docs: SCREENS errata 1.4 and 4.10 (demo console)") changed only `.gitignore` (`.env.local`) and `docs/plans/FYP_Part2_Demo_Console_Phase_Plan.md`; `frontend/SCREENS.md` was not in it.
- At the user's instruction the three SCREENS edits were committed as `16a841c` ("docs: SCREENS errata 1.4 and 4.10 (demo console), SCREENS.md edits"). Checked after the commit: line 65 has no "[redacted]"; line 389 says "See the alert below."; line 420 ends "X1's message follows the chip unless the end reason is `completed`: after a completed run the message describes the reset, not the run, and the report card says how the run went."
- While that commit was being made, the three lines were edited in the working tree by someone else, with two slips on line 420 (`completed` without backticks, and a closing ".."). Both were corrected to the brief's text and the commit amended before anything else. The amended commit is `16a841c`.

### Changed

| File | Lines | Change |
|---|---|---|
| `frontend/src/demo/PhaseCard.tsx` | 139-140 | At `idle` with `end_reason` not null, X1's message shows only when `end_reason` is not `completed` |
| `frontend/src/mocks/demoHandlers.ts` | 36, 68 | `RESET_MESSAGE` ("killed member back, switchback to patroni-0, 60 s of quiet"); the completed run's final message, previously null |
| `frontend/src/demo/PhaseCard.test.tsx` | 40-56 | The aborted test becomes `test.each` over aborted, gate_failed and error; a new completed test |
| `frontend/src/mocks/demoHandlers.test.ts` | 97-98 | The completed run's idle X1 carries the reset line |

Unchanged, as the brief says: idle with no last run, `blocked`, every other phase, the report card, the milestones, the controls, the chart.

### Tests and results

| Check | Before | After |
|---|---|---|
| `npm run typecheck` | clean | clean |
| `npx vitest run` | 67 files, 800 tests, all pass | 67 files, 803 tests, all pass |

- Red first: the completed test and the mock test failed before the change (2 failed, 26 passed in the two files).
- idle after completed: the "Completed" chip shows, the message does not (`PhaseCard.test.tsx:50`).
- idle after aborted, gate_failed and error: chip and message show (`PhaseCard.test.tsx:40`).
- idle with no last run (`PhaseCard.test.tsx:34`) and blocked (`PhaseCard.test.tsx:69`): unchanged and passing.

### Item 4 (D606)

- No file in `frontend/` other than `SCREENS.md` (before the erratum) contains "redacted" (searched `*.ts`, `*.tsx`, `*.json`, `node_modules` excluded). No code or test relies on an `X-Demo-Key: [redacted]` line. Nothing changed for it.

### Deviations

1. No branch and no worktree; work on `main` (user's instruction, overrides the brief and plan 13.3).
2. `npm ci` not run: the existing `frontend/node_modules` on `main` was used.
3. Dev note numbering: B2's range was CC-160 to CC-179. CC-180 to CC-182 in `docs/dev-notes/demo-b2.md` are the user's name-search and copy-button work, not B2's. This follow-up's entry is CC-183 (ruling), so B2's range now runs past CC-179.
4. The SCREENS errata commit `16a841c` was made by Claude Code at the user's instruction (the brief has the user make it).
5. Found, not changed: at `idle` with no last run, `PhaseCard` shows "No run in progress" and does not show X1's message (`PhaseCard.tsx:132-133`), and no other part of `/demo` renders `status.message`. The brief's example ("No demo key is configured, so the controls are refused.") assumed it shows. Scope item 2 says "as now", so it stays as it was.

### Facts for the next package (E1)

1. Mock mode (`npm run dev:mock`, key `demo`), idle after a completed run: the Run phases card shows chip "No run", no step current, then "Last run:" with the "Completed" chip, no message line, and the last run's milestones. The report card shows the run's report.
2. Mock mode, idle after an aborted run: "Last run:" with the "Aborted" chip, then X1's message: "Abort requested; the run is stopping and resetting." after Abort, or "Inject fault not pressed within 30 s. The run stopped by itself." when the fault deadline passed. Milestones of the last run stay.
3. On the real API the same rule holds for any message X1 sends at idle after a completed run; gate_failed and error keep their message.
4. Idle with no last run does not show X1's message (deviation 5).

### Requests to other packages

None.
