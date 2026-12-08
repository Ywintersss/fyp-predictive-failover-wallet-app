# Implementation notes: demo console, package B3 (live chart and its parts)

Plan: `docs/plans/FYP_Part2_Demo_Console_Phase_Plan.md` v1.4 on `main` (`ff1dce3`), Sections 4.2, 4.4, 11.5 and 12. Spec: SCREENS 4.10 items 4 and 7, DESIGN 10.8, 10.8.1 and 13 item 11. Brief: B3 v1.0, 8 Dec 2026, with the user's rulings of 8 Dec on the conflict list. Numbering range for this package: CC-150 to CC-159.

### CC-150 · Decision · DEMO-B3 · 2026-12-08
- **What:** `placeLiveSeconds`, `tInjOffsetS`, `ghostId` and the internal `placeLiveMilestones` in `frontend/src/components/demo/placement.ts`. A milestone kind can arrive twice (`promotion`); lookups take the last one in the array. An unparseable `at` is logged with `console.error` and treated as missing. Rounding is `Math.round` plus 0, so -0.5 shows as 0, not -0; halves round up (82.5 to 83, -1.5 to -1). Duplicates by `t_s` merge with the later one winning; output is sorted by `t_inj_s`. Tests: 14 in `placement.test.ts`, RED first (missing module).
- **Why:** SCREENS 4.10 item 4; brief scope 1.
- **Alternatives:** Throwing on a bad time (would take the whole page to the error boundary over one bad milestone).
- **Affects:** `frontend/src/components/demo/placement.ts`, `placement.test.ts`, `types.ts`
- **Needs review:** No

### CC-151 · Decision · DEMO-B3 · 2026-12-08
- **What:** The four chips render through a private `DemoBadge` that copies `StatusBadge`'s markup and classes (`inline-flex items-center gap-xs rounded-full px-sm py-0.5 text-label-sm`, a `size-3.5` icon with `aria-hidden`, then the word). Colours are DESIGN 10.8's pairs through token utilities only. Icons: lucide `Circle`, `ClipboardCheck`, `Activity`, `Zap`, `TriangleAlert`, `FileText`, `RotateCcw`, `OctagonX` (phases); `ArrowLeftRight`, `TriangleAlert`, `Minus` (run outcomes); `CircleCheck`, `Ban`, `ShieldAlert`, `CircleX` (end reasons); `CircleCheck`, `Ban`, `Clock`, `Unplug`, `CircleX` (request outcomes). Tests: 20 in `chips.test.tsx`, one per value, checking the word, the classes and an icon.
- **Why:** `StatusBadge` takes a closed `StatusKind` union and is not B3's file. User's ruling of 8 Dec, item 2.
- **Alternatives:** A generic variant on `StatusBadge` (needs another package's file; offered as a later request in the stop report).
- **Affects:** `frontend/src/components/demo/DemoBadge.tsx`, `chips.tsx`, `chips.test.tsx`
- **Needs review:** No

### CC-152 · Decision · DEMO-B3 · 2026-12-08
- **What:** The D389 clip compares the unrounded start of a live second (`t_s + offset`) with the end of the window: the `window_closed` milestone (`at - fault_injected.at`) when held, else 83.041 s. A second starting at or after it is dropped. Before the injection is known nothing is clipped.
- **Why:** D389; plan 11.5 item 1. User's ruling of 8 Dec (the unrounded value is the start of the second).
- **Alternatives:** Clipping on the rounded `t_inj` (would keep or drop the boundary second depending on the rounding).
- **Affects:** `frontend/src/components/demo/placement.ts`
- **Needs review:** No

### CC-153 · Decision · DEMO-B3 · 2026-12-08
- **What:** Chart geometry. The x domain runs from -60 to +91 so the +90 bucket (90 to 91 s) fits; ticks stop at +90. A bucket at `t` is drawn from `t` to `t + 1` with a 1px gap; line points sit at `t + 0.5`, and a missing second starts a new line segment. The SVG width follows its container through `ResizeObserver` (720px where it is missing, as in jsdom). "Under 640px" is the viewport, through `matchMedia("(max-width: 639.98px)")`: height 200px and ticks every 30 s; otherwise 240px and every 15 s. The y top is `max(40, ceil(max / 10) * 10)` over both runs' ok and failed values (`chartMath.ts`, 6 tests). The hatch is a `<pattern>` with a per-instance id from `useId`.
- **Why:** DESIGN 10.8 and 10.8.1 items 1 and 2.
- **Alternatives:** A fixed `viewBox` scaled to width (would stretch the text).
- **Affects:** `frontend/src/components/demo/scale.ts`, `chartMath.ts`, `LiveChart.tsx`, `GhostOverlay.tsx`
- **Needs review:** No

### CC-154 · Decision · DEMO-B3 · 2026-12-08
- **What:** When LiveChart holds a run. A run is held when `seconds` or `milestones` is not empty, or the phase is `preparing` to `resetting`. With no run held: "Start a run to see live traffic." and the measured-window band (the recorded run alone, injection at 0). With a run held and no injection: "0 is now until the fault reaches the primary." and no band. With the injection: the band and no note. The Now line is drawn in `warming_up` to `reporting` at `newest t_inj + 1` (the right edge of the newest placed second), only when a second is placed and it is on the axis. With phase null there is no Now line, and the aria-label says "phase not known yet".
- **Why:** SCREENS 4.10 item 4; DESIGN 10.8.1 items 3 and 4; user's ruling of 8 Dec on phase null.
- **Alternatives:** Treating `preparing` with no data as "no run" (would say "Start a run" while a run is starting).
- **Affects:** `frontend/src/components/demo/LiveChart.tsx`
- **Needs review:** No

### CC-155 · Decision · DEMO-B3 · 2026-12-08
- **What:** Milestone markers. Recorded markers come from `ghost.milestones`; live ones from `placeLiveMilestones` (none before the injection). Each run's markers are numbered 1 to n by time; for the live run that is X1's milestones sorted by `at`, including any that fall off the axis, so a dot's number matches the page's milestone list. Markers outside -60 to +91 are not drawn (a live `load_started` is usually near -70). Labels from `MILESTONE_SHORT_LABEL` stack in three rows above the plot by a width estimate of 6.5px a character; a fourth crowded label becomes a numbered dot in its own row under the label rows. Each marker has a `<title>` such as "This run: Promoted, +20.0 s from the fault (milestone 5)".
- **Why:** DESIGN 10.8.1 item 5; brief scope 2 and 5; user's ruling of 8 Dec (markers off the axis are not drawn).
- **Alternatives:** Numbering across both runs (would not match the page's list, which holds live milestones only).
- **Affects:** `frontend/src/components/demo/MilestoneMarkers.tsx`, `milestoneLabels.ts`
- **Needs review:** No
- **Addendum (9 Dec, review item 4):** Recorded markers do become dots when their label finds no row; before this they showed 1 to n, which could clash with live numbers. `layoutMarkers` now lays out all visible markers once. A live dot keeps the milestone's number. A recorded dot gets its own sequence R1, R2 ... by `t_inj_s` among recorded dots only, and its `<title>` ends "(R1)" instead of "(milestone N)". A recorded marker with a label row has no number in its title. A two-character dot uses radius 9 instead of 7. LiveChart adds one note when any recorded dot is drawn: "Recorded run markers: R1 First fail +14.3 s, R2 First ack +14.3 s." (ends with a full stop, like the other notes). Test: "crowded recorded markers become dots R1, R2 ...", RED first.

### CC-156 · Decision · DEMO-B3 · 2026-12-08
- **What:** The "Last 10 s" sentence sums the live run's last 10 placed seconds (fewer if fewer are held) and the recorded run's seconds over the same `t_inj` range. It is shown only when a live second is placed. With a null ghost the second half reads "Recorded run at the same point: still loading." "Show the numbers" is a `DataTable` with one row per second held by either run, "n/a" where a run has no value, caption "Transfers per second, by second from the fault", empty message "No seconds yet." Legend and table headers say "live estimate" for this run (DESIGN 13 item 11).
- **Why:** SCREENS 4.10 item 4.
- **Alternatives:** None considered.
- **Affects:** `frontend/src/components/demo/LiveChart.tsx`, `chartMath.ts`
- **Needs review:** Yes. The copy "still loading", "No seconds yet." and the table caption is not in SCREENS; B2 or the spec owner may want other words.
- **Addendum (9 Dec, review item 3):** "still loading", "Recorded run (loading)" and "No requests yet." accepted. "No seconds yet." is now "No traffic yet." The numbers table's caption and first column switch as reviewed: "Transfers per second (0 is now)" and "Seconds (0 is now)" before the injection, the earlier caption and "Seconds from fault" after it. The switch uses the condition the window band uses (injection known, or no run held), because with no run held the chart shows the recorded run alone, aligned at the fault, and "0 is now" would be wrong. Tests: caption and header before and after the injection, and the empty message, RED first. The review's open copy points are closed.

### CC-157 · Decision · DEMO-B3 · 2026-12-08
- **What:** `RecentRequestsTable` on `DataTable`. Time column: "Seconds from fault" with a sign (`+12.4`, `-5.0`) once `tInjOffsetS` is known, else "Seconds since load start" unsigned; one decimal. Operation "Transfer" or "Balance read"; `RequestOutcomeChip`; "Latency (ms)" rounded to whole ms, "n/a" when null. Rows are keyed by position. Empty message "No requests yet." No `aria-live`. Tests: 4 in `RecentRequestsTable.test.tsx`.
- **Why:** SCREENS 4.10 item 7; user's ruling of 8 Dec (index keys).
- **Alternatives:** Latency to one decimal (the Load Generator's figure is not that precise in a glance table).
- **Affects:** `frontend/src/components/demo/RecentRequestsTable.tsx`
- **Needs review:** No

### CC-158 · Decision · DEMO-B3 · 2026-12-08
- **What:** The four ghost files from C1's follow-up (`demo-c1/4`) in `frontend/public/ghosts/`, byte for byte: sizes and sha256 checked against the follow-up table before the commit and again from the committed blobs. `.gitattributes` (`text=auto eol=lf`) leaves them unchanged (LF only). `testGhosts.ts` (test only) reads them from `process.cwd()/public/ghosts`, because `import.meta.url` is not a file URL in a non-test module under Vitest, and checks each against the `GhostRun` shape at runtime. Tests: 8 in `ghosts.test.ts`, including 038d's first failed bucket at 47 and its `first_failed_write` at +48.684.
- **Why:** Brief, ghost files section; plan 11.5 item 2 and Section 12.
- **Alternatives:** A JSON import (would type the file from its content, not check it against `GhostRun`).
- **Affects:** `frontend/public/ghosts/*.json`, `frontend/src/components/demo/testGhosts.ts`, `ghosts.test.ts`
- **Needs review:** No

### CC-159 · Finding · DEMO-B3 · 2026-12-08
- **What:** Verification. Baseline on `main` in this worktree: typecheck clean, 48 files and 539 tests passed. After B3: typecheck clean, 55 files and 603 tests (64 new); build passes. Of four full runs, two passed outright and two had one failure each in an existing timing-bound page test not touched by B3 (`StatusPage.test.tsx` "S1 polls on its interval and stops when the route is left", then "the dev component page is registered in dev builds"). `StatusPage.test.tsx` alone passed three times out of three. The slowest B3 test takes 298 ms. A preview Vite server was running during those runs. No linter exists; the gate is typecheck plus `npm test` with `guards.test.ts` (user's ruling of 8 Dec, item 1). A visual check in Chromium at 960px light and 390px dark, with a temporary untracked harness, led to `demo-b3/7`: numbered dots got their own row (they covered the band label) and the Now label moved to the top of the plot.
- **Why:** Brief scope 6.
- **Alternatives:** None.
- **Affects:** None
- **Needs review:** Yes. The two timing failures are in other packages' tests; they did not occur at baseline in one run.
- **Addendum (9 Dec, review item 5):** After the user stopped the preview Vite server and deleted `frontend/b3-preview/`, and after `demo-b3/10`: typecheck clean, then two full `npm test` runs, each 55 files and 606 tests passed (603 plus 3 new), no failures. The timing failures did not recur.
