# Implementation notes: demo console, package R2 (the console's recommend arm)

Prompt: R2 in `claude/CC_Prompts_Demo_Recommend.md` v1.0 (12 Dec 2026), decisions D608 to D610, with the user's rulings of 12 Dec on R2's conflict list (items 1 to 11). Spec: `frontend/SCREENS.md` 4.10.x "Recommend arm (D608 to D610)", committed on `main` as `0f05662`. Contract: `contract-v0.6.0` (R0). Numbering range for this package: CC-210 to CC-229.

### CC-210 · Decision · DEMO-R2 · 2026-12-12
- **What:** `npm run gen:api` for contract 0.6.0. Three files stopped typechecking, as R0 listed: `ARM_LABEL` (`demo/report.ts`), `MILESTONE_LABEL` (`demo/phases.ts`), `MILESTONE_SHORT_LABEL` (`components/demo/milestoneLabels.ts`). Labels added: `recommend: "Recommend"`, long label "Control plane recommended a switchover", short label "Recommended" (ruling 5). Type aliases `DemoDecisionRequest`, `Recommendation`, `RecommendationState` in `demo/types.ts`; `RecommendationState` and `DecidedRecommendationState` in `components/demo/types.ts`. Tests RED first (3 failing).
- **Why:** R2 build item 1; ruling 5.
- **Alternatives:** None.
- **Affects:** `frontend/src/api/schema.d.ts`, `frontend/src/demo/report.ts`, `frontend/src/demo/phases.ts`, `frontend/src/demo/types.ts`, `frontend/src/components/demo/milestoneLabels.ts`, `frontend/src/components/demo/types.ts`, their tests
- **Needs review:** No

### CC-211 · Deviation · DEMO-R2 · 2026-12-12
- **What:** B3's test in `components/demo/index.test.ts` capped short marker labels at 10 characters. The addendum's "Recommended" has 11. The cap is now 11. DESIGN 10.8.1 item 5 names no length, and `MilestoneMarkers.tsx` measures each label for stacking (`labelWidth`), so the wider label stacks correctly.
- **Why:** The spec (SCREENS 4.10.x item 6) wins over a component test's own limit.
- **Alternatives:** A shorter label such as "Recommend" (differs from the spec).
- **Affects:** `frontend/src/components/demo/index.test.ts`
- **Needs review:** No

### CC-212 · Decision · DEMO-R2 · 2026-12-12
- **What:** X8 in `demo/client.ts` as a fourth `DemoCommand` kind, `{ kind: "decision"; body: DemoDecisionRequest }`, sent once through `sendDemoCommand` like X4 to X6 (same `execute`, same 202 `DemoStatus` check, same key handling, no retry). `alertFor` takes a route (`"command"` default, `"decision"`): for X8 only the 409 `DEMO_WRONG_PHASE` entry differs, title "The decision window has closed." plus the server's message, for every 409 message (ruling 11). 401, 422 and 429 are shared. Tests RED first (8 failing).
- **Why:** R2 build item 2; SCREENS 4.10.x item 3.
- **Alternatives:** A separate send function (would duplicate `execute` and the 202 check).
- **Affects:** `frontend/src/demo/client.ts`, `frontend/src/demo/alerts.ts`, their tests
- **Needs review:** No

### CC-213 · Decision · DEMO-R2 · 2026-12-12
- **What:** The arm control's third option "Recommend (threshold 0.25)"; Start sends `arm: "recommend"`. While a recommend run is held, the disabled control shows that option selected with its label unchanged (ruling 6). The helper from SCREENS 4.10.x item 1 shows under the arm control while recommend is the arm shown. Tests RED first (3 failing).
- **Why:** R2 build item 3; ruling 6.
- **Alternatives:** Relabelling the option "Recommend" while held (not chosen, ruling 6).
- **Affects:** `frontend/src/demo/ControlsCard.tsx`, `ControlsCard.test.tsx`
- **Needs review:** No

### CC-214 · Decision · DEMO-R2 · 2026-12-12
- **What:** `RecommendationChip` for the four decided states: Approved (info, icon Check), Declined (info, icon X), No decision (muted, icon Clock), Too late (warning, icon TriangleAlert). Approved and Declined use the chip set's existing `INFO` kind (`bg-info-bg text-info-fg`); none of the four uses `SUCCESS`, and a test checks that. Pending has no chip (the card shows the countdown). Exported from `components/demo/index.ts`. Tests RED first (5 failing).
- **Why:** Ruling 9: the colour must not judge the decision, since approving is right on slow-then-crash and wrong on slow-recovers.
- **Alternatives:** Approved success and Declined muted (refused by ruling 9).
- **Affects:** `frontend/src/components/demo/chips.tsx`, `chips.test.tsx`, `index.ts`, `index.test.ts`, `types.ts`
- **Needs review:** No

### CC-215 · Decision · DEMO-R2 · 2026-12-12
- **What:** `demo/recommendation.ts`, pure functions for the card and the report rows. `recommendationView(status, nowMs, offsetMs)` gives no card unless X1's arm is recommend; then: waiting ("Waiting for the control plane's recommendation.") from preparing through observing while no recommendation and no `window_closed`; none ("The score stayed below {theta}...") once `window_closed` is there without one; pending, decided (approved, declined, expired, too_late) from `status.recommendation`. Past observing with neither (an aborted run) there is no card. At idle the card keeps the final state while X1 names the arm (ruling 7). `{score}` to 3 decimals, `{theta}` as sent, `{t}` and `{d}` to 1 decimal rounded half up, `{n}` whole seconds rounded up and never below 0 (ruling 8). Every time difference is integer milliseconds from the ISO strings through `instantToNanos`, as BigInt. The injection is the `fault_injected` milestone, else the report's `injected_at`. A missing or unreadable time is logged with `console.error` and the sentence drops the number. `recommendationReportCells(report)` gives the "Recommendation" and "Raised" values of SCREENS 4.10.x item 5. Tests RED first (collection error), 25 cases.
- **Why:** R2 build items 4 and 6; rulings 7 and 8.
- **Alternatives:** Date arithmetic on `Date.parse` (drops sub-millisecond digits; ruling 8 asks for integer milliseconds).
- **Affects:** `frontend/src/demo/recommendation.ts`, `recommendation.test.ts`
- **Needs review:** No

### CC-216 · Decision · DEMO-R2 · 2026-12-12
- **What:** `demo/RecommendationCard.tsx`. Title "Switchover recommended" while pending, "Recommendation" otherwise, with the chip beside it when decided. Buttons "Approve switchover" (danger) and "Decline" (secondary), no confirm dialog. Disabled: without a key ("Enter the demo key to decide."), during the read freeze or an evaluation run (the same reason lines as `ControlsCard`), at 0 s left, while a press is in flight, and after a 202 until X1's `checked_at` moves past the 202's. The clock offset is X1's `checked_at` minus `Date.now()` when each status arrives, kept in state; the countdown re-renders with the page's `useNow` tick. Errors show inline with the debug block, as in `ControlsCard`; a 401 forgets the key. Guard check c in `guards.test.ts` passes unchanged: the card imports `demo/client` and uses the freeze gate (ruling 10, no change to `guards.test.ts`). Tests RED first (collection error), 20 cases; the harness needed a `ToastProvider` for the debug block's copy button.
- **Why:** R2 build item 4; SCREENS 4.10.x items 2 and 3.
- **Alternatives:** Computing the offset at render time (would drift with the browser clock between polls).
- **Affects:** `frontend/src/demo/RecommendationCard.tsx`, `RecommendationCard.test.tsx`
- **Needs review:** No

### CC-217 · Decision · DEMO-R2 · 2026-12-12
- **What:** `recordedArm(arm)` in `demo/report.ts` maps recommend to reactive (D610). `LiveChartCard`: for a recommend run the "Compare with" select is replaced by the caption "Recorded run: reactive arm (no approval)" and the ghost is always the reactive run of the scenario (ruling 2). `comparedGhostId` no longer relies on `otherArm` mapping recommend to reactive by accident. Tests RED first, in a new `demo/LiveChartCard.test.tsx`.
- **Why:** R2 build item 5; SCREENS 4.10.x item 4; ruling 2.
- **Alternatives:** Keeping the select with both options on reactive.
- **Affects:** `frontend/src/demo/report.ts`, `frontend/src/demo/LiveChartCard.tsx`, `LiveChartCard.test.tsx`
- **Needs review:** No

### CC-218 · Decision · DEMO-R2 · 2026-12-12
- **What:** `ReportCard` for a recommend run: header "Recommend, threshold 0.25, switchover on approval"; two columns, "This run (live estimate)" and "Reactive, evaluation" (from `ghosts.same`), with only the reactive pack figures in the "Results pack" list (ruling 3); rows "Recommendation" and "Raised" after "Promoted member", the evaluation cell empty, "Raised" only with a recommendation (ruling 4). Reactive and proactive runs unchanged. `pages/DemoPage.tsx` (ruling 1, two changes only): `RecommendationCard` between `PhaseCard` and `LiveChartCard`; `ReportWithGhosts` reads `ghostId(scenario, recordedArm(arm))` and passes `other: null` for recommend, so no `*-recommend.json` is ever requested. Build items 4 (placement), 5 and 6 share `ReportCard.tsx` and `DemoPage.tsx`, so they are one commit (`demo-r2/6`) instead of three. Tests RED first (8 failing).
- **Why:** R2 build items 4 to 6; rulings 1, 3 and 4.
- **Alternatives:** Three commits that each leave `ReportCard.tsx` half changed.
- **Affects:** `frontend/src/demo/ReportCard.tsx`, `ReportCard.test.tsx`, `frontend/src/pages/DemoPage.tsx`, `DemoPage.test.tsx`
- **Needs review:** No

### CC-219 · Decision · DEMO-R2 · 2026-12-12
- **What:** Mock recommend run in `mocks/demoHandlers.ts`, on the compressed clock: raised at injection + 1.0 s, offered 0.2 s later, deadline min(offered + 5 s, injection + 6 s), score 0.27, theta 0.25. A decision is seen 0.2 s after the press (`decided_at`); an approval emits `act` then and promotes 1 s later (`switchover` ok). Without an approval, slow-then-crash fails over at injection + 7 s (Patroni's own failover, after the window) and slow-recovers has no failover. An abort while pending gives `expired`. The decision route: 422 for anything but `{decision: approve|decline}`; then 409 `DEMO_WRONG_PHASE` "No recommendation is waiting for a decision.", "A decision was already sent.", or "The decision window is closed."; else 202 with "Approval sent; the switchover starts in a moment." or "Decline sent.". The mock checks "already sent" before "closed", so a second press after the deadline reads "already sent"; R1's real order may differ, and both are the same 409 code and alert. `recommendation` is kept at idle with the report, and theta is 0.25 for recommend. Key `demo` as before. Tests RED first (8 failing).
- **Why:** R2 build item 8.
- **Alternatives:** Real-run timings (15 s and 35 s windows) in mock mode (slow to click through; the mock compresses every phase).
- **Affects:** `frontend/src/mocks/demoHandlers.ts`, `demoHandlers.test.ts`
- **Needs review:** No

### CC-220 · Fact · DEMO-R2 · 2026-12-12
- **What:** `demo/recommendFlow.test.tsx` runs the full app on `/demo` against the mock for approve, decline and expiry. Two test faults were found and fixed in the test, not the product: (1) a race, where the test moved the mock clock before the mock had handled the decision POST, so the mock stamped the press 0.2 s late; the test now waits for the POST in the request log first; (2) on the compressed clock five markers fall within about 2 s of the injection, so "Recommended" stacks into a numbered dot (DESIGN 10.8.1 item 5); the test asserts the marker's `<title>` ("This run: Recommended, +1.0 s from the fault") instead. Three runs in a row passed.
- **Why:** R2 build item 9 (the mock flow end to end).
- **Alternatives:** None.
- **Affects:** `frontend/src/demo/recommendFlow.test.tsx`
- **Needs review:** No

### CC-221 · Fact · DEMO-R2 · 2026-12-12
- **What:** `npm run build` warns that the main chunk is over 500 kB. Not new: `main`'s frontend sources built in this worktree give 502.27 kB; R2's give 509.75 kB (+7.5 kB). No change made.
- **Why:** Recorded so the warning is not read as an R2 regression.
- **Alternatives:** Code splitting (not in R2's scope).
- **Affects:** None.
- **Needs review:** No
