# Implementation notes: demo console, package B2 (the /demo page)

Plan: `docs/plans/FYP_Part2_Demo_Console_Phase_Plan.md` v1.4 on `main` (`ff1dce3`), Sections 4.3, 5.2, 5.3, 11.4, 13 and 14. Spec: SCREENS 1.1, 1.4, 1.5, 1.6, 2.2, 2.3, 3, 4.8, 4.10; DESIGN 10.8 and 13. Brief B2 v1.0 with the user's rulings 1 to 4 and A to G of 8 Dec, rulings 1 to 9 on the first stop (8 Dec), and the update of 9 Dec after B1 and B3 merged. Numbering range: CC-160 to CC-179.

### CC-160 · Decision · DEMO-B2 · 2026-12-08
- **What:** The demo client (`frontend/src/demo/client.ts`) reuses the app's one openapi-fetch client from `ApiContext`, so the 5 s timeout and the no-retry rule apply unchanged. The key goes in the typed `params.header["X-Demo-Key"]` of X3 to X6, which the generated schema requires on exactly those four routes. X1 and X2 are not in this file (CC-177). X3 to X6 go through a small local `execute` that records the SCREENS 2.3 debug fields. `lib/api.ts` is not edited.
- **Why:** Ruling 1 to 4: prefer reusing `lib/api.ts`'s exports. `runRequest` cannot carry X4 to X6: its `classify` counts only 200 and 201 as success, so a 202 `DemoStatus` would read as unknown. `execute` and `debugFor` in `api.ts` are not exported, so about 25 lines that build a `RequestDebug` are copied into `client.ts`. `RequestDebug` has no header field, so the key cannot reach the debug block or `logRequest`.
- **Alternatives:** A second client with a key middleware (a second timeout path to keep in step); exporting `execute` from `api.ts` (B0's file).
- **Affects:** `frontend/src/demo/client.ts`, `frontend/src/demo/client.test.ts`, `frontend/src/demo/types.ts`
- **Needs review:** No

### CC-161 · Decision · DEMO-B2 · 2026-12-08
- **What:** SCREENS 4.10's alert table is decoded by code and HTTP status together (`frontend/src/demo/alerts.ts`). A known code with another status, a 422, a body that is not the envelope, a timeout or no response is the "No answer from the control API" alert. `DEMO_WRONG_PHASE` and `DEMO_BLOCKED` add the server's message.
- **Why:** The table names a status with each code, and its last row covers "any other status".
- **Alternatives:** Code only (a `DEMO_BUSY` with a 500 would show as busy).
- **Affects:** `frontend/src/demo/alerts.ts`, `frontend/src/demo/alerts.test.ts`
- **Needs review:** No

### CC-162 · Decision · DEMO-B2 · 2026-12-08
- **What:** `frontend/src/demo/useDemoQuery.ts` is the package's one direct `useQuery`, and since step 11 the only file that sends X1 and X2: it holds their two request functions and the hooks `useDemoStatus` and `useLiveFeed`. It never reads the freeze and sets `meta: { tracksConnection: false }`. `refetchIntervalInBackground` keeps TanStack's default of false, which gives the pause while the tab is hidden. Intervals come from `DemoIntervalsContext` (1 s by default; tests shorten them).
- **Why:** Ruling 1: `useWalletQuery` (`app/useWalletQuery.ts:22-23`) turns a query off while frozen, which SCREENS 1.5 forbids for X1 and X2. `connection.ts:46` already honours `tracksConnection`.
- **Alternatives:** An option on `useWalletQuery` (a shared file; the ruling chose the separate hook).
- **Affects:** `frontend/src/demo/useDemoQuery.ts`, `frontend/src/demo/config.ts`, `frontend/src/demo/polls.ts`
- **Needs review:** No. Until B1's guard change is on this branch, the CC-044 guard test fails on `demo/b2` (CC-167).

### CC-163 · Decision · DEMO-B2 · 2026-12-08
- **What:** X2's held data (`useLiveFeed` in `useDemoQuery.ts`, merge logic `applyFeed` in `polls.ts`): seconds merged by `t_s` with the newer value winning, samples and totals replaced, `totals.t_s` -1 read as "no second closed" (`totals` null). `after_s` is the newest held `t_s`, sent only while the held run ID equals X1's `run_id`; otherwise it is omitted, so a new run is read from its start. A 404 `DEMO_NOT_RUNNING` is returned as no data and changes nothing. The held seconds clear when X1 shows a different non-null `run_id`, or when a feed for another run arrives.
- **Why:** SCREENS 1.5 and 4.10 states; plan 11.4 fact 3. In `preparing` the `run_id` is null (plan 5.3), so the last run's seconds stay until the new run's ID appears in `warming_up`.
- **Alternatives:** Clearing at Start (the run ID is not known yet, and plan 11.4 fact 3 keeps the run's seconds).
- **Affects:** `frontend/src/demo/polls.ts`, `frontend/src/demo/useDemoQuery.ts`, `frontend/src/demo/polls.test.tsx`
- **Needs review:** No

### CC-164 · Decision · DEMO-B2 · 2026-12-08
- **What:** Dev proxy (ruling A). `frontend/vite.proxy.ts`: `resolveDemoTarget` (http or https, else start-up stops naming `WALLET_DEMO_TARGET`), a `/api/demo` entry ahead of `/api` with `changeOrigin: true`, and `demoProxyNotePlugin`, which logs "WALLET_DEMO_TARGET is not set: /api/demo goes to the wallet API target." once at dev-server start when the variable is unset and mocks are off. `frontend/vite.config.ts` needed four changed lines to read the variable and pass it: the import (line 4), `const demoTarget = resolveDemoTarget(serverEnv.WALLET_DEMO_TARGET);` (line 12) and the `plugins` and `proxy` lines (lines 16 and 18).
- **Why:** The first matching proxy entry wins, as in `vercel.json` (plan 11.3). `changeOrigin` is true because the control hostname behind the tunnel is routed by host name; a local control API ignores Host. Dev server only; nothing on the measured path.
- **Alternatives:** Reading `process.env` inside `vite.proxy.ts` without touching `vite.config.ts` (would skip `.env` files, unlike `WALLET_API_TARGET`, D192).
- **Affects:** `frontend/vite.proxy.ts`, `frontend/vite.proxy.test.ts`, `frontend/vite.config.ts`, `frontend/vite.config.test.ts`
- **Needs review:** No. The four `vite.config.ts` lines were granted after the fact (ruling 4 of 8 Dec). Checked: `npm run build` with `WALLET_DEMO_TARGET=http://b2-dummy-demo-target.invalid:9` set; `dist/` holds no file with that value, with `WALLET_DEMO_TARGET` or with `WALLET_`.

### CC-165 · Decision · DEMO-B2 · 2026-12-08
- **What:** Mock control API (`frontend/src/mocks/demoHandlers.ts`), computed from an injectable clock on each request. Compressed timing: preparing 2 s, warming_up 4 s, fault deadline 30 s after `fault_ready`, press to injection 1.5 s, observing 8 s, reporting 2 s, resetting 3 s. `run_id` is null in `preparing`. `act`, `primary_frozen` and the report's two milestones arrive in `reporting`, placed by their own times. `promotion` is sent twice and the second replaces the first. Outcomes: slow-then-crash is `failover`; slow-recovers is `false_failover` on proactive and `no_failover` on reactive, with D389's nulls. Key `demo`: 422 without the header (not counted), 401 for a wrong key, 429 for every keyed route for 60 s after five wrong keys in 60 s. The `slow`, `timeout` and `network-error` scenarios apply. Registered by one line in `frontend/src/mocks/browser.ts:9`, plus its import at line 3; `mocks/handlers.ts` is untouched.
- **Why:** SCREENS 2.3; ruling 2.
- **Alternatives:** Timers that move the run (hard to test, and they keep running after a test).
- **Affects:** `frontend/src/mocks/demoHandlers.ts`, `frontend/src/mocks/demoHandlers.test.ts`, `frontend/src/mocks/browser.ts`
- **Needs review:** No

### CC-166 · Decision · DEMO-B2 · 2026-12-08
- **What:** Copy that SCREENS and DESIGN do not give word for word: the reason lines "Lost contact with the control API." and "Connecting to the control API." (Start and Inject fault in those states); "Applying the fault. It reaches the primary in a few seconds." under Inject fault; the key helper "Needed for Start, Inject fault and Abort. Watching needs no key."; card titles "Controls", "Run phases", "Report", "Milestones", "Results pack"; the report's first column "Figure"; "Last run: {reason}" at idle; the lane's empty line "No transfers from this browser yet."; the lane column "From fault".
- **Why:** DESIGN 10.1: a disabled button needs a reason line. The states table names lost contact and connecting but no reason line for them.
- **Alternatives:** None considered.
- **Affects:** `frontend/src/demo/controls.ts`, `frontend/src/demo/ControlsCard.tsx`, `frontend/src/demo/KeyField.tsx`, `frontend/src/demo/PhaseCard.tsx`, `frontend/src/demo/ReportCard.tsx`, `frontend/src/demo/LaneCard.tsx`
- **Needs review:** Yes (wording)

### CC-167 · Decision · DEMO-B2 · 2026-12-08
- **What:** The read freeze stops X3 to X7 and the lane's T1 and T3 (SCREENS 1.6 item 1: only L1, X1 and X2 pass). `controlState` takes `frozenReason`; while it is set, all three buttons and "Check key" are disabled with that line ("An evaluation run is in progress." during an evaluation run, otherwise `useFreezeReason`'s text). Since step 11 every file with a value import from `demo/client` reads the freeze itself: `ControlsCard.tsx` computes `frozenReason` from `useRunStatus` and `useFreezeReason` (the page no longer passes it), and `KeyField.tsx` checks `useFrozen` before X3. `useLane` checks `useFrozen` before sending, as `useMoneyRequest` does. Found by B1's CC-054 guard in `test/guards.test.ts`.
- **Why:** SCREENS 1.6 item 1 and the CC-054 guard. Until B1 merges, `running` is true during a demo run too (`runStatus.tsx:44`), so on `demo/b2` a demo run disables the controls and the lane. B1's change to `running` removes that.
- **Alternatives:** Letting X3 to X6 through the freeze (SCREENS 1.6 names only X1 and X2).
- **Affects:** `frontend/src/demo/controls.ts`, `frontend/src/demo/ControlsCard.tsx`, `frontend/src/demo/ControlsCard.test.tsx`, `frontend/src/demo/KeyField.tsx`, `frontend/src/demo/useLane.ts`, `frontend/src/pages/DemoPage.tsx`
- **Needs review:** No. Ruling 1 of 8 Dec: B1 adds `demo/useDemoQuery.ts` (line 55), `demo/useDemoQuery.ts` and `demo/client.ts` (line 67) and `demo/useLane.ts` (`FREEZE_CHECKED`), plus a test that X1 and X2 appear only in `useDemoQuery.ts`. `demo/polls.ts` is not listed; it now sends nothing. Until B1's change is on this branch the CC-044 and CC-054 guard tests fail here, on exactly `demo/useDemoQuery.ts` (1 + 3 lines), `demo/client.ts` (5) and `demo/useLane.ts` (3).

### CC-168 · Decision · DEMO-B2 · 2026-12-08
- **What:** The lane without `useMoneyRequest` (ruling 3). Reused, imported unchanged: `runRequest` and `runCheck` (`lib/api.ts`), `failureFor`, `rejectionFor`, `UNKNOWN_MESSAGE`, `STILL_UNREACHABLE`, `NOT_SENT_MESSAGE` (`outcome/messages.ts`), `useDisplayedBalance` (`app/balances.tsx`), `invalidateAccountReads` (`app/queries.ts`), `DebugDetails`, `BalanceCard`, `StatusBadge`. Nothing copied. A `rejected` outcome shows the Failed badge with the rejection message, because DESIGN 10.8 gives the lane four badges (Sent, Failed, Unknown, Not sent). Every press has a fresh ID (ruling F), so a 409 `IDEMPOTENCY_CONFLICT` is always `failed`. Attempts, with their debug fields, are kept in `vl-demo-lane` (at most 50, newest first); the account choice in `vl-demo-lane-account`.
- **Why:** D376 point 5; `useMoneyRequest.ts:53-54` always writes to `vl-session-attempts`.
- **Alternatives:** An option on `useMoneyRequest` (ruling 3: do not change it).
- **Affects:** `frontend/src/demo/useLane.ts`, `frontend/src/demo/laneStore.ts`, `frontend/src/demo/LaneCard.tsx`, `frontend/src/demo/LaneCard.test.tsx`
- **Needs review:** No

### CC-169 · Decision · DEMO-B2 · 2026-12-08
- **What:** Seed accounts 998, 999 and 1000 are three rows in `SEED_ACCOUNTS` (`frontend/src/mocks/fixtures.ts`), built from B1's `DEMO_ACCOUNTS` since step 20 so the IDs have one source, owner names "Seed account 998" to "Seed account 1000" (the real seed's names, `services/tests/unit/test_dbinit_pure.py:17`) and RM 10,000.00 each. `FIXTURE_IDS` is unchanged. The full suite passed with the rows in (no account count or picker list changed). Since step 19 the page passes `DEMO_ACCOUNTS` to the lane.
- **Why:** Ruling 2 of 8 Dec, option (a): the lane then runs on the wallet's one mock, inside its timeout, network-error and run-lock scenarios.
- **Alternatives:** (b) a ledger in `demoHandlers.ts` (a second copy of the wallet's mock logic); (c) a request to B1.
- **Affects:** `frontend/src/mocks/fixtures.ts`
- **Needs review:** No. The mock balance is a choice; the real seed balance is not in the contract.

### CC-170 · Decision · DEMO-B2 · 2026-12-08
- **What:** Until B3's merge the end reason and run outcome were plain words. Since step 17 they are B3's `EndReasonChip` (idle, after a run, "Last run: {chip}") and `RunOutcomeChip` (report header), and `PhaseChip` sits beside the "Run phases" title, so the phase shows also when `blocked` replaces the step list. All three come from `components/demo/index.ts`.
- **Why:** Brief, ORDER; DESIGN 10.8.
- **Alternatives:** The phase chip inside the current step (the step already says "Now"; under `blocked` there is no step).
- **Affects:** `frontend/src/demo/PhaseCard.tsx`, `frontend/src/demo/ReportCard.tsx`, `frontend/src/pages/DemoPage.tsx`
- **Needs review:** No

### CC-171 · Decision · DEMO-B2 · 2026-12-08
- **What:** Report (`frontend/src/demo/report.ts`). Seconds from injection are computed from the report's ISO times with `instantToNanos` (BigInt), shown with 3 decimals. MTTR null shows "No MTTR", or "No MTTR, no failover" for `no_failover` (D389); a null first failure or first ack shows "None". The label-to-row table `FIGURE_ROW` is empty (ruling C), so every pack figure goes to the "Results pack" list. The recorded run's own values for the two time rows come from its milestones (`first_failed_write`, `first_ack_after_promotion`), which need no label match. Cells with nothing to show read "Not recorded".
- **Why:** Brief item 8; D380, D389; ruling C.
- **Alternatives:** Float subtraction of `Date` values (rounding).
- **Affects:** `frontend/src/demo/report.ts`, `frontend/src/demo/ReportCard.tsx`, `frontend/src/demo/ReportCard.test.tsx`
- **Needs review:** No. `FIGURE_ROW` is filled after B3's merge, and may need a follow-up if C1's relabelled files arrive later.

### CC-172 · Decision · DEMO-B2 · 2026-12-08
- **What:** Start's blocked reason line reads "The cluster is blocked. See the alert below.". SCREENS 4.10 said "above", but item 3 puts the blocked alert in place of the step list, below the controls card.
- **Why:** Ruling 3 of 8 Dec. The user applies the same one-word erratum to SCREENS.md.
- **Alternatives:** Placing the blocked alert above the controls card (moves it away from where item 3 puts it).
- **Affects:** `frontend/src/demo/controls.ts`, `frontend/src/demo/logic.test.ts`
- **Needs review:** No

### CC-173 · Decision · DEMO-B2 · 2026-12-08
- **What:** Scenario and arm are disabled by wrapping the two `SegmentedControl`s in a native `<fieldset disabled>`, which disables every radio inside. `components/forms/SegmentedControl.tsx` has no `disabled` prop and is not B2's file.
- **Why:** DESIGN 10: native first.
- **Alternatives:** A `disabled` prop on `SegmentedControl` (another package's file).
- **Affects:** `frontend/src/demo/ControlsCard.tsx`
- **Needs review:** No

### CC-174 · Finding · DEMO-B2 · 2026-12-08
- **What:** Two existing tests timed out once in a full run on this machine. `src/routes.test.tsx` "the dev component page is registered in dev builds" failed on the first run after `DemoPage` was added to `routes.tsx`; it then passed three times alone and in the next full run. `src/pages/ActivityPage.test.tsx` "history pages 20 rows at a time" timed out once (5 s) in a full run and passed alone. Neither file is B2's.
- **Why:** The routes test waits 1 s for a lazily imported page; a cold transform of the larger module graph can take longer.
- **Alternatives:** None taken.
- **Affects:** None
- **Needs review:** No. After the merge of 9 Dec the timeouts did not recur: on the final code two full runs each passed 67 files and 792 tests (the run straight after `npm ci`, before steps 17 to 20, passed 67 files and 778 tests).

### CC-175 · Finding · DEMO-B2 · 2026-12-08
- **What:** Test-first order: steps 1 to 4, 6, 7 and 8 and the freeze change in step 9 had their tests run RED before the code. The pure control and phase logic of step 5 and the page of step 9 were written in the same pass as their tests, so no RED run was observed for them. Afterwards (ruling 5 of 8 Dec) the code was broken on purpose once per test group, the tests run, and the file restored with `git checkout`; no broken state was committed:
  - `controls.ts`, Inject fault's enable condition flipped (`if (!status.fault_enabled) return on;`): `logic.test.ts` 1 failed of 18, `ControlsCard.test.tsx` 2 failed of 18.
  - `controls.ts`, Start no longer waits for contact (the `contact !== null` check dropped): `logic.test.ts` 1 failed of 18, `ControlsCard.test.tsx` 1 failed of 18.
  - `DemoPage.tsx`, the `PhaseCard` line dropped: `DemoPage.test.tsx` 4 failed of 5.
  - `DemoPage.tsx`, the lost-contact alert line dropped: `DemoPage.test.tsx` 1 failed of 5.
  Steps 11, 13 and 15 were test-first with RED observed (13: both new milestone tests failed; 15: the wording test failed). Steps 17 and 18 were test-first with RED observed (17: five chip tests; 18: three figure-table tests). The page tests of step 19 were written after the code, so each was checked by breaking the code once and restoring it with `sed`:
  - `useGhostRun.ts` refetching a loaded ghost (`enabled: true`): "each ghost is read once" failed.
  - `DemoPage.tsx` showing held data for any run (`current = held.runId !== null`): "in preparing the last run's samples are not shown" failed.
  - `DemoPage.tsx` passing no same-arm ghost to the report: "both arms' recorded runs fill their columns" failed.
- **Why:** Recorded so the review knows which tests were seen failing, and how.
- **Alternatives:** None.
- **Affects:** `frontend/src/demo/controls.ts`, `frontend/src/demo/phases.ts`, `frontend/src/demo/logic.test.ts`, `frontend/src/pages/DemoPage.tsx`, `frontend/src/pages/DemoPage.test.tsx`
- **Needs review:** No

### CC-176 · Decision · DEMO-B2 · 2026-12-08
- **What:** The page's milestone list keeps every milestone X1 holds, a kind sent twice included, sorted by `at` (stable, so equal times keep X1's order), and shows each row's position as a number, 1, 2, 3 and so on, in an `<ol>`. This replaces CC-165's "one entry per kind, the later one winning" in the list; the mock still sends `promotion` twice.
- **Why:** B3's request through ruling 7 of 8 Dec: B3's numbered dots (`numberMarkers` in `components/demo/MilestoneMarkers.tsx` on `demo/b3`) number all live milestones sorted by time, and DESIGN 10.8.1 item 5 matches a dot to this list. Tested with a second promotion that arrives last but happened earlier, which takes number 3 and moves the rest down.
- **Alternatives:** Keeping one row per kind (the numbers would then not match the chart's dots).
- **Affects:** `frontend/src/demo/phases.ts`, `frontend/src/demo/PhaseCard.tsx`, `frontend/src/demo/logic.test.ts`, `frontend/src/demo/PhaseCard.test.tsx`
- **Needs review:** No

### CC-177 · Decision · DEMO-B2 · 2026-12-08
- **What:** Ruling 1 of 8 Dec, choices and results.
  - (a) X1 and X2 folded into `useDemoQuery.ts` (`statusRequest`, `liveRequest`, `useDemoStatus`, `useLiveFeed`; the `useDemoQuery` helper is no longer exported). `polls.ts` keeps only pure state: `demoQueryKeys`, `DemoConnection`, `LIVE_PHASES`, `HeldLive`, `EMPTY_LIVE`, `applyFeed`. Each request-call line in `useDemoQuery.ts` (lines 22, 27, 28) names `/api/demo/status` or `/api/demo/live`.
  - (b) `client.ts` holds X3 to X7, `execute` and its debug record; no hooks, no `useQuery`, no timers, and it never names X1's or X2's path. There is no key middleware: the key goes per call into the typed `X-Demo-Key` header param of X3 to X6 only (CC-160), so nothing needs keying by path.
  - (c) X7 is `readGhostRun(api, ghostId)` in `client.ts` (`GET /ghosts/{ghost_id}.json` through `runRead`, no key). Its caller arrives with the live chart card, after B3's merge, and must be freeze-gated.
  - (d) Value importers of `demo/client`: `ControlsCard.tsx` (calls `useFreezeReason`) and `KeyField.tsx` (calls `useFrozen`). Error decoding was already its own module (`alerts.ts`).
  - (e) Grep results: X1 and X2 paths outside tests, mocks and `*.d.ts`: only `demo/useDemoQuery.ts`. Request calls or `useQuery` in `polls.ts`: none. Hooks, `useQuery`, timers or X1 and X2 paths in `client.ts`: none.
  - B1's runtime request (ruling 8): `DemoPage.test.tsx` renders the full app on `/demo` under `run-active` with an active account; X1, X2 and L1 each go out at least twice, and the request log holds nothing else from the first render on.
- **Why:** D395 allows one freeze-exempt file.
- **Alternatives:** Keeping the hooks in `polls.ts` with X1 and X2 passed in (the hook file would still be a caller).
- **Affects:** `frontend/src/demo/useDemoQuery.ts`, `frontend/src/demo/polls.ts`, `frontend/src/demo/client.ts`, `frontend/src/demo/ControlsCard.tsx`, `frontend/src/demo/KeyField.tsx`, `frontend/src/pages/DemoPage.tsx`, their tests
- **Needs review:** No. The real guard test runs once main is merged in.

### CC-178 · Decision · DEMO-B2 · 2026-12-09
- **What:** The live chart card and X7 (brief items 6 and 9).
  - `LiveChartCard.tsx`: title "Transfers per second", a "Compare with" select ("{Other arm}, recorded run (other arm)", the default, and "{Arm}, recorded run (same arm)"), and B3's `LiveChart`, which draws the sentences, the "Show the numbers" table and the recorded-run notes itself. The ghost ID is `ghostId(scenario, arm)` from the run the page shows.
  - The scenario and arm choice moved from `ControlsCard` to the page (`choice` and `onChoice` props), and `shownChoice` in `controls.ts` gives both the controls and the chart the same pair: this browser's choice at idle, X1's run from Start until idle.
  - X7: `ghostQuery(api, id)` in `client.ts` builds the query options (the request line stays in the client); `useGhostRun.ts` reads them through `useWalletQuery`, so the read freeze stops X7, with `meta: { tracksConnection: false }`. A ghost that has loaded is never read again (the query turns off once its data is cached). A failed read shows "The recorded run could not be loaded. Reload the page to try again." and is not retried.
  - The report takes both arms' ghosts for the report's scenario through the same hook; a ghost shared with the chart is read once.
  - The chart and the "Recent requests" card (B3's `RecentRequestsTable` under an h2 "Recent requests") get the held seconds and samples only while the held run ID equals X1's `run_id`. In `preparing` (`run_id` null) they start empty; at idle X1 keeps the last `run_id`, so the finished run stays.
  - Tests: `createGhostHandlers` in `mocks/demoHandlers.ts` serves the committed files in tests; the browser worker does not register it, so in mock mode Vite serves `public/ghosts/`.
- **Why:** SCREENS 4.10 items 4 and 7; SCREENS 1.6 (X7 frozen, ruling 1c); B3 facts 3 to 9.
- **Alternatives:** A ghost hook calling `readGhostRun(api, ...)` directly in a new file (would need a new CC-054 list entry, which the update of 9 Dec rules out). Note for review: B1's CC-054 regex does not match `ghostQuery(api, id)`, so `useGhostRun.ts` is held to the freeze by B1's check c (a value import of `demo/client` needs a freeze gate; it calls `useWalletQuery`) and by the runtime test, in which no `/ghosts/` request leaves during `run-active`.
- **Affects:** `frontend/src/demo/LiveChartCard.tsx`, `frontend/src/demo/useGhostRun.ts`, `frontend/src/demo/client.ts`, `frontend/src/demo/controls.ts`, `frontend/src/demo/ControlsCard.tsx`, `frontend/src/demo/ControlsCard.test.tsx`, `frontend/src/mocks/demoHandlers.ts`, `frontend/src/pages/DemoPage.tsx`, `frontend/src/pages/DemoPage.test.tsx`
- **Needs review:** Yes (the "Compare with" option wording, and the regex note above).

### CC-179 · Decision · DEMO-B2 · 2026-12-09
- **What:** `FIGURE_ROW` (`report.ts`) maps eleven labels from the four files in `frontend/public/ghosts/`, exactly as C1 wrote them. Time to recovery: the two MTTR means (pack) and `MTTR, run 038d`, `a87c`, `90b8` (run figures). Failed transfers in the window: "Failed transfers in each of 5 runs" and "Failed transfers, run 90b8" (pack) and the four "Failed transfers in the 83.041 s window, run ..." (run figures). Not mapped, so listed under "Results pack": the single-run failed-transfer figures that come several to an arm ("lowest of 5", "highest of 5", "value 1 of 3" to "3 of 3"), disruption, crossings and TP or FP rates. The first-failure and first-ack rows still take the recorded run's own value from its milestones.
- **Why:** Ruling C. A row cell holds one pack figure; picking one of several single-run values would hide the others.
- **Alternatives:** Matching by label prefix ("MTTR, ") (would silently map a relabelled figure).
- **Affects:** `frontend/src/demo/report.ts`, `frontend/src/demo/ReportCard.test.tsx`
- **Needs review:** No. A test fails if a mapped label disappears from every file; relabelled files need the table updated.

### CC-180 · Decision · Find account by name · 2026-12-09
- **What:** "Find by ID" in the header is now "Find account", with the field "Name or account ID". A full UUID is checked with A2 as before. Any other text goes to Q1 with a new optional `q` (1 to 100 characters): accounts whose `owner_name` contains `q`, ignoring case. `strpos` does the match, so `%` and `_` are plain text. One match switches; several are listed to pick from; none says "No account matches that name or ID." A failed search says "Can't search right now. Try again in a moment." and is not retried.
- **Why:** The user asked for it: nobody remembers an account ID.
- **Alternatives:** Matching names against the 50 accounts the picker already loads (the first commit, `dbc1004`); it could not find an account past the first 50.
- **Affects:** `contract/wallet_contract/app.py`, `contract/openapi.json`, `frontend/src/api/schema.d.ts`, `services/wallet_services/query/app.py`, `services/wallet_services/query/reads.py`, `frontend/src/app/AccountSwitcher.tsx`, `frontend/src/app/queries.ts`, `frontend/src/mocks/db.ts`, `frontend/src/mocks/handlers.ts`, and the tests beside them.
- **Notes:** The search has its own SQL (`q1-search-first`, `q1-search-next`), so Q1 without `q` and its plan are unchanged. There is no index on `owner_name`, so a search scans `accounts`; the Load Generator never calls Q1, so measurement is not touched. `SCREENS.md` 1.8.2 still says "Find by ID"; the user waived the spec change request. The new database test in `services/tests/db/test_query.py` has not run yet (the dev cluster was down).
- **Needs review:** No.

### CC-181 · Finding · Find account by name · 2026-12-09
- **What:** After CC-180 the deployed name search returned every account. The live Query Service answered `?q=zzzznomatch` and `?q=` with the full list and 200, so it was still the old image. The image workflow's contract guard refuses to build when `contract/` differs from the nearest `contract-v*` tag, and it differed from `contract-v0.4.0`. Fix: `wallet-contract` 0.5.0 (tag `contract-v0.5.0`), `wallet-services` 0.2.2 pinned to it, and the self-check, its unit test and the workflow's jq check expect contract 0.5.0. Local self-check: `"wallet_contract": "0.5.0"`, `"ok": true`.
- **Why:** A contract change needs a new contract tag before CI builds an image (brief D3).
- **Affects:** `contract/pyproject.toml`, `contract/README.md`, `contract/uv.lock`, `services/pyproject.toml`, `services/uv.lock`, `services/wallet_services/cli.py`, `services/tests/unit/test_cli.py`, `.github/workflows/wallet-services-image.yml`
- **Needs review:** No. The new image still has to be pinned in the infrastructure repository (`infra/scripts/pin-image.sh fyp/wallet-services 0.2.2-<sha>`) before the cluster runs it.

### CC-182 · Decision · Find account by name · 2026-12-09
- **What:** Two frontend changes. (1) Send money: the field "Paste an account ID" is now "Account ID or name". A full ID is checked with A2 as before. Other text is searched on blur with Q1 `q` (CC-180), leaving out the sending account: one match becomes the recipient, several are listed as buttons under the field (group "Matching accounts"), none says "No account matches that name or ID.", and a failed search says "Can't search right now. Try again in a moment." The CC-064 stale rules apply to the search as they do to A2. (2) Header: a copy button beside the account picker copies the active account's ID ("Copy active account ID", toast "Active account ID copied"). The copy logic moved out of `IdText` into `CopyIdButton`, which `IdText` now uses.
- **Why:** The user asked for both.
- **Alternatives:** A copy button on every row of the picker. The picker is a native select, and options cannot hold buttons; a custom listbox would be a larger change.
- **Affects:** `frontend/src/app/RecipientField.tsx`, `frontend/src/app/AccountSwitcher.tsx`, `frontend/src/components/data/CopyIdButton.tsx` (new), `frontend/src/components/data/IdText.tsx`, `frontend/src/pages/SendPage.test.tsx`, `frontend/src/app/shell.test.tsx`
- **Needs review:** No. Like Find account, the name search needs the 0.2.2 Query Service on the cluster; until then it gets the unfiltered list back.

### CC-183 · Decision · DEMO-B2 · 2026-12-10
- **What:** B2 follow-up 1 (D605). At phase `idle` with a last run held, `PhaseCard` shows the end reason chip, and shows X1's message only when `end_reason` is not `completed` (`frontend/src/demo/PhaseCard.tsx:139-140`). Idle with no last run, `blocked` and every other phase are unchanged. The mock's completed run now ends with the reset's last phase line, "killed member back, switchback to patroni-0, 60 s of quiet", as the real API does (`frontend/src/mocks/demoHandlers.ts:36,68`), so the rule is visible in `npm run dev:mock`.
- **Why:** SCREENS 4.10 item 3 as amended (errata commit `16a841c`). After a completed run the message describes the reset and is wrong on three of the four scenario and arm combinations; the report card carries the outcome.
- **Alternatives:** Fixing the text in `demo-run.sh` (needs a new demo-control image, which waits until after E1, D603).
- **Affects:** `frontend/src/demo/PhaseCard.tsx`, `frontend/src/demo/PhaseCard.test.tsx`, `frontend/src/mocks/demoHandlers.ts`, `frontend/src/mocks/demoHandlers.test.ts`
- **Needs review:** No. Numbering note: B2's range was CC-160 to CC-179; CC-180 to CC-182 are the user's name-search and copy-button work, not B2's, so this entry is CC-183 by ruling.
