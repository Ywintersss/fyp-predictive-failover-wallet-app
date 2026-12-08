# Implementation notes: demo console, package B2 (the /demo page)

Plan: `docs/plans/FYP_Part2_Demo_Console_Phase_Plan.md` v1.4 on `main` (`ff1dce3`), Sections 4.3, 5.2, 5.3, 11.4, 13 and 14. Spec: SCREENS 1.1, 1.4, 1.5, 1.6, 2.2, 2.3, 3, 4.8, 4.10; DESIGN 10.8 and 13. Brief B2 v1.0 with the user's rulings 1 to 4 and A to G of 8 Dec. Numbering range: CC-160 to CC-179.

### CC-160 · Decision · DEMO-B2 · 2026-12-08
- **What:** The demo client (`frontend/src/demo/client.ts`) reuses the app's one openapi-fetch client from `ApiContext`, so the 5 s timeout and the no-retry rule apply unchanged. The key goes in the typed `params.header["X-Demo-Key"]` of X3 to X6, which the generated schema requires on exactly those four routes. X1 and X2 go through `runRead`. X3 to X6 go through a small local `execute` that records the SCREENS 2.3 debug fields. `lib/api.ts` is not edited.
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
- **What:** `frontend/src/demo/useDemoQuery.ts` is the package's one direct `useQuery`, used only by X1 and X2. It never reads the freeze and sets `meta: { tracksConnection: false }`. `refetchIntervalInBackground` keeps TanStack's default of false, which gives the pause while the tab is hidden. Intervals come from `DemoIntervalsContext` (1 s by default; tests shorten them).
- **Why:** Ruling 1: `useWalletQuery` (`app/useWalletQuery.ts:22-23`) turns a query off while frozen, which SCREENS 1.5 forbids for X1 and X2. `connection.ts:46` already honours `tracksConnection`.
- **Alternatives:** An option on `useWalletQuery` (a shared file; the ruling chose the separate hook).
- **Affects:** `frontend/src/demo/useDemoQuery.ts`, `frontend/src/demo/config.ts`, `frontend/src/demo/polls.ts`
- **Needs review:** No. Until B1 adds the file to `test/guards.test.ts`, the CC-044 guard test fails on `demo/b2` (CC-167 lists the full request).

### CC-163 · Decision · DEMO-B2 · 2026-12-08
- **What:** X2's held data (`useLiveFeed` in `polls.ts`): seconds merged by `t_s` with the newer value winning, samples and totals replaced, `totals.t_s` -1 read as "no second closed" (`totals` null). `after_s` is the newest held `t_s`, sent only while the held run ID equals X1's `run_id`; otherwise it is omitted, so a new run is read from its start. A 404 `DEMO_NOT_RUNNING` is returned as no data and changes nothing. The held seconds clear when X1 shows a different non-null `run_id`, or when a feed for another run arrives.
- **Why:** SCREENS 1.5 and 4.10 states; plan 11.4 fact 3. In `preparing` the `run_id` is null (plan 5.3), so the last run's seconds stay until the new run's ID appears in `warming_up`.
- **Alternatives:** Clearing at Start (the run ID is not known yet, and plan 11.4 fact 3 keeps the run's seconds).
- **Affects:** `frontend/src/demo/polls.ts`, `frontend/src/demo/polls.test.tsx`
- **Needs review:** No

### CC-164 · Decision · DEMO-B2 · 2026-12-08
- **What:** Dev proxy (ruling A). `frontend/vite.proxy.ts`: `resolveDemoTarget` (http or https, else start-up stops naming `WALLET_DEMO_TARGET`), a `/api/demo` entry ahead of `/api` with `changeOrigin: true`, and `demoProxyNotePlugin`, which logs "WALLET_DEMO_TARGET is not set: /api/demo goes to the wallet API target." once at dev-server start when the variable is unset and mocks are off. `frontend/vite.config.ts` needed four changed lines to read the variable and pass it: the import (line 4), `const demoTarget = resolveDemoTarget(serverEnv.WALLET_DEMO_TARGET);` (line 12) and the `plugins` and `proxy` lines (lines 16 and 18).
- **Why:** The first matching proxy entry wins, as in `vercel.json` (plan 11.3). `changeOrigin` is true because the control hostname behind the tunnel is routed by host name; a local control API ignores Host. Dev server only; nothing on the measured path.
- **Alternatives:** Reading `process.env` inside `vite.proxy.ts` without touching `vite.config.ts` (would skip `.env` files, unlike `WALLET_API_TARGET`, D192).
- **Affects:** `frontend/vite.proxy.ts`, `frontend/vite.proxy.test.ts`, `frontend/vite.config.ts`, `frontend/vite.config.test.ts`
- **Needs review:** Yes: `vite.config.ts` was not named in ruling A.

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
- **What:** The read freeze stops X3 to X6 and the lane's T1 and T3 (SCREENS 1.6 item 1: only L1, X1 and X2 pass). `controlState` takes `frozenReason`; while it is set, all three buttons and "Check key" are disabled with that line ("An evaluation run is in progress." during an evaluation run, otherwise `useFreezeReason`'s text). `useLane` checks `useFrozen` before sending, as `useMoneyRequest` does. Found by B1's CC-054 guard in `test/guards.test.ts`, which also lists the modules that may call the API directly.
- **Why:** SCREENS 1.6 item 1 and the CC-054 guard. Until B1 merges, `running` is true during a demo run too (`runStatus.tsx:44`), so on `demo/b2` a demo run disables the controls and the lane. B1's change to `running` removes that.
- **Alternatives:** Letting X3 to X6 through the freeze (SCREENS 1.6 names only X1 and X2).
- **Affects:** `frontend/src/demo/controls.ts`, `frontend/src/demo/ControlsCard.tsx`, `frontend/src/demo/KeyField.tsx`, `frontend/src/demo/useLane.ts`, `frontend/src/pages/DemoPage.tsx`
- **Needs review:** Yes. Request to B1 for `test/guards.test.ts`: `demo/useDemoQuery.ts` in the direct-`useQuery` allowance (line 55); `demo/client.ts` and `demo/polls.ts` in `REQUEST_DEFINITIONS` (line 67; X1 and X2 are exempt from the freeze like L1); `demo/useLane.ts` in `FREEZE_CHECKED` (line 69). Until then the CC-044 and CC-054 guard tests fail on `demo/b2`.

### CC-168 · Decision · DEMO-B2 · 2026-12-08
- **What:** The lane without `useMoneyRequest` (ruling 3). Reused, imported unchanged: `runRequest` and `runCheck` (`lib/api.ts`), `failureFor`, `rejectionFor`, `UNKNOWN_MESSAGE`, `STILL_UNREACHABLE`, `NOT_SENT_MESSAGE` (`outcome/messages.ts`), `useDisplayedBalance` (`app/balances.tsx`), `invalidateAccountReads` (`app/queries.ts`), `DebugDetails`, `BalanceCard`, `StatusBadge`. Nothing copied. A `rejected` outcome shows the Failed badge with the rejection message, because DESIGN 10.8 gives the lane four badges (Sent, Failed, Unknown, Not sent). Every press has a fresh ID (ruling F), so a 409 `IDEMPOTENCY_CONFLICT` is always `failed`. Attempts, with their debug fields, are kept in `vl-demo-lane` (at most 50, newest first); the account choice in `vl-demo-lane-account`.
- **Why:** D376 point 5; `useMoneyRequest.ts:53-54` always writes to `vl-session-attempts`.
- **Alternatives:** An option on `useMoneyRequest` (ruling 3: do not change it).
- **Affects:** `frontend/src/demo/useLane.ts`, `frontend/src/demo/laneStore.ts`, `frontend/src/demo/LaneCard.tsx`, `frontend/src/demo/LaneCard.test.tsx`
- **Needs review:** No

### CC-169 · Open · DEMO-B2 · 2026-12-08
- **What:** Seed accounts 998, 999 and 1000 are not in the mock database (`frontend/src/mocks/fixtures.ts` holds five fixture people). In mock mode the lane's T1 and Q2 for those IDs would answer 404. The lane tests use three fixture accounts through the `accounts` prop. The page's `LANE_ACCOUNTS` stays empty until B1's `demo/accounts.ts` is on this branch (ruling B), so the page shows no lane yet.
- **Why:** `fixtures.ts` and `db.ts` belong to no package; adding accounts there could change other tests (for example the Q1 picker's list).
- **Alternatives:** (a) three seed rows in `fixtures.ts`; (b) `demoHandlers.ts` answers T1, Q2 and T3 for the three IDs with its own small ledger; (c) a request to B1.
- **Affects:** `frontend/src/pages/DemoPage.tsx`
- **Needs review:** Yes: needs a ruling.

### CC-170 · Decision · DEMO-B2 · 2026-12-08
- **What:** Until B3's chips are on this branch, the end reason (`PhaseCard.tsx`) and the run outcome (`ReportCard.tsx`) are plain words with the chip texts of DESIGN 10.8. They are replaced by `EndReasonChip` and `RunOutcomeChip` in the step after B3's merge. The live chart card and the recent requests card are not built yet; `useLiveFeed` already runs on the page.
- **Why:** Brief, ORDER.
- **Alternatives:** None.
- **Affects:** `frontend/src/demo/PhaseCard.tsx`, `frontend/src/demo/ReportCard.tsx`, `frontend/src/pages/DemoPage.tsx`
- **Needs review:** No

### CC-171 · Decision · DEMO-B2 · 2026-12-08
- **What:** Report (`frontend/src/demo/report.ts`). Seconds from injection are computed from the report's ISO times with `instantToNanos` (BigInt), shown with 3 decimals. MTTR null shows "No MTTR", or "No MTTR, no failover" for `no_failover` (D389); a null first failure or first ack shows "None". The label-to-row table `FIGURE_ROW` is empty (ruling C), so every pack figure goes to the "Results pack" list. The recorded run's own values for the two time rows come from its milestones (`first_failed_write`, `first_ack_after_promotion`), which need no label match. Cells with nothing to show read "Not recorded".
- **Why:** Brief item 8; D380, D389; ruling C.
- **Alternatives:** Float subtraction of `Date` values (rounding).
- **Affects:** `frontend/src/demo/report.ts`, `frontend/src/demo/ReportCard.tsx`, `frontend/src/demo/ReportCard.test.tsx`
- **Needs review:** No. `FIGURE_ROW` is filled after B3's merge, and may need a follow-up if C1's relabelled files arrive later.

### CC-172 · Open · DEMO-B2 · 2026-12-08
- **What:** SCREENS 4.10 gives Start the reason line "The cluster is blocked. See the alert above.", but item 3 puts the blocked alert in place of the step list, which is below the controls card. The page follows item 3, so the alert is below the line that points to it.
- **Why:** The two passages disagree on placement.
- **Alternatives:** Placing the blocked alert above the controls card (moves it away from where item 3 puts it).
- **Affects:** `frontend/src/demo/PhaseCard.tsx`, `frontend/src/demo/controls.ts`
- **Needs review:** Yes: a spec question, not changed here.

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
- **Needs review:** No

### CC-175 · Finding · DEMO-B2 · 2026-12-08
- **What:** Test-first order: steps 1 to 4, 6, 7 and 8 and the freeze change in step 9 had their tests run RED before the code. The pure control and phase logic of step 5 and the page of step 9 were written in the same pass as their tests, so no RED run was observed for them.
- **Why:** Recorded so the review knows which tests were not seen failing.
- **Alternatives:** None.
- **Affects:** `frontend/src/demo/controls.ts`, `frontend/src/demo/phases.ts`, `frontend/src/demo/logic.test.ts`, `frontend/src/pages/DemoPage.tsx`, `frontend/src/pages/DemoPage.test.tsx`
- **Needs review:** No
