# Demo console package B3: live chart, recorded-run overlay, markers, recent requests, chips, stop report

Written 8 Dec 2026. Plan: `docs/plans/FYP_Part2_Demo_Console_Phase_Plan.md` v1.4 on `main` (`ff1dce3`), Sections 4.2, 4.4, 11.5 and 12. Brief: B3 v1.0 with the user's rulings of 8 Dec. Notes: `docs/dev-notes/demo-b3.md` (CC-150 to CC-159).

## 1. State

```
$ git worktree list
D:/Projects/FYP/fyp-predictive-failover-wallet-app  ff1dce3 [main]
D:/Projects/FYP/wallet-app-b1                       ff1dce3 [demo/b1]
D:/Projects/FYP/wallet-app-b2                       ff1dce3 [demo/b2]
D:/Projects/FYP/wallet-app-b3                       ff1dce3 [demo/b3]   (at start)
D:/Projects/FYP/wallet-app-spec                     587fb18 [demo/spec]
$ git log --oneline main..demo/b3
c0168d8 demo-b3/8: dev notes CC-150 to CC-159
75c937d demo-b3/7: numbered dots get their own row, Now label at the plot top (visual check)
5ddb871 demo-b3/6: public index for B2 and MILESTONE_SHORT_LABEL coverage test
7731455 demo-b3/5: RecentRequestsTable on the Data table component
2c44d48 demo-b3/4: LiveChart with recorded-run overlay, milestone markers and ghost file tests
36c4d89 demo-b3/3: phase, run outcome, end reason and request outcome chips on DemoBadge
2665e23 demo-b3/2: type aliases, placeLiveSeconds, tInjOffsetS, ghostId with tests
7265542 demo-b3/1: add the four recorded-run ghost files (C1 follow-up demo-c1/4)
```

- Branch `demo/b3` is `main` (`ff1dce3`) plus eight commits and this report. Nothing pushed, merged or tagged.
- Files changed: only `frontend/src/components/demo/**`, `frontend/public/ghosts/**`, `docs/dev-notes/demo-b3.md` and this file (ruling of 8 Dec, item 3).
- Left behind, not committed: an untracked preview harness `frontend/b3-preview/` in the B3 worktree, and its Vite dev server on port 5193 (PID 24152). Deleting them was not permitted in the session; the user removes them.
- In the main worktree: the user's uncommitted `.gitignore` change, untouched.

## 2. What was built

1. **Ghost files** (CC-158). The four files of C1's follow-up in `frontend/public/ghosts/`, checked against the follow-up table before the commit and from the committed blobs after it:

| File | Run | Bytes | sha256 |
|---|---|---|---|
| `slow-then-crash-reactive.json` | `r-20261201T153113Z-038d` | 13313 | `47856458c561276fd60c826cd3557a97f334d4f4e812c19ed2e205c31f717648` |
| `slow-then-crash-proactive.json` | `r-20261203T032753Z-a87c` | 13938 | `6c9d3bd9568f5238ad5f8baf816a0e779eb4c2c4b809a9de81a6cefe072a12a8` |
| `slow-recovers-proactive.json` | `r-20261201T161838Z-90b8` | 13516 | `0428e28f8caa5c5d53db8fc3dfd1289d7dc03ee6bd78d9a8b4ce158bb2ada42e` |
| `slow-recovers-reactive.json` | `r-20261201T094513Z-ee8a` | 12343 | `e51317aefdde6a03239b4cce888bce1617a66a58c61fa7ecacb81dae4205b018` |

2. **Placement** (CC-150, CC-152). `placeLiveSeconds`, `tInjOffsetS`, `ghostId`; the D389 clip on the unrounded start of the second.
3. **LiveChart** (CC-153 to CC-156). Legend, SVG, notes, "Last 10 s" sentence, "Show the numbers" table. Internal parts: `GhostOverlay`, `MilestoneMarkers`, `scale.ts`, `chartMath.ts`.
4. **RecentRequestsTable** (CC-157), on `DataTable`.
5. **Chips** (CC-151). `PhaseChip`, `RunOutcomeChip`, `EndReasonChip`, `RequestOutcomeChip` through the private `DemoBadge`.
6. **`MILESTONE_SHORT_LABEL`**: Load on, Ready, Pressed, Fault, Acted, Frozen, Promoted, First fail, First ack, Window end, Load off.

## 3. Tests and results

In `D:\Projects\FYP\wallet-app-b3\frontend`, Node v24.21.0 through `fnm use 24`:

| Check | Before B3 (`ff1dce3`) | After B3 (`c0168d8`) |
|---|---|---|
| `npm run typecheck` | clean | clean |
| `npx vitest run` | 48 files, 539 passed | 55 files, 603 passed (see note) |
| `npm run build` | not run | built |
| `guards.test.ts` (hex, `dark:`, `Number(`, pins) | 10 passed | 10 passed |

New tests (64): `placement.test.ts` 14, `chips.test.tsx` 20, `chartMath.test.ts` 6, `ghosts.test.ts` 8, `LiveChart.test.tsx` 10, `RecentRequestsTable.test.tsx` 4, `index.test.ts` 2.

Note on the full suite (CC-159): four full runs after B3. Two passed 603 of 603. Two had one failure each, in a different existing test each time: `src/pages/StatusPage.test.tsx` "S1 polls on its interval and stops when the route is left", then "the dev component page is registered in dev builds". Neither test imports B3 code. `StatusPage.test.tsx` alone: 3 runs, 5 of 5 each. The preview Vite server was running during all four runs. The baseline was one run.

Visual check: Chromium through Playwright at 960px (light) and 390px (dark) on the temporary harness. Commit `demo-b3/7` came from it.

No lint script exists; the gate is typecheck plus `npm test` (ruling of 8 Dec, item 1).

## 4. Deviations

1. **Chips on a private `DemoBadge`**, not on `StatusBadge` (CC-151). Ruling of 8 Dec, item 2.
2. **No lint** (ruling of 8 Dec, item 1).
3. **Copy not in SCREENS** (CC-156, CC-157): "Recorded run at the same point: still loading.", "Recorded run (loading)", "No seconds yet.", "No requests yet.", the numbers table caption "Transfers per second, by second from the fault" and its column headers. Needs review.
4. **Test-only helper in `src/`**: `frontend/src/components/demo/testGhosts.ts` uses `node:fs` and is imported only by tests (CC-158).

## 5. Facts for the next package

1. **Exports from `frontend/src/components/demo/index.ts`** match the brief's interface with no difference:
   - Types: `LiveSecond`, `LiveSample`, `Milestone`, `MilestoneKind`, `DemoPhase`, `DemoEndReason`, `DemoRunOutcome`, `GhostRun`, `DemoArm`, `DemoScenario`, `LiveChartProps`, `RecentRequestsTableProps`.
   - Values: `LiveChart`, `RecentRequestsTable`, `PhaseChip`, `RunOutcomeChip`, `EndReasonChip`, `RequestOutcomeChip`, `ghostId`, `tInjOffsetS`, `placeLiveSeconds`, `MILESTONE_SHORT_LABEL`. `index.test.ts` fails if the list changes.
2. **Ghost files**: sizes and sha256 in Section 2. Served at `/ghosts/<ghost_id>.json` by Vite from `public/`.
3. **LiveChart with `phase` null**: no Now line; the aria-label ends "Current phase not known yet."; everything else is drawn from `seconds`, `milestones` and `ghost`.
4. **LiveChart with no seconds**: no live series and no "Last 10 s" sentence. If `milestones` is also empty and the phase is not `preparing` to `resetting` (null, `idle`, `blocked`), it shows "Start a run to see live traffic." and the measured-window band. Otherwise, with no injection it shows "0 is now until the fault reaches the primary.", and with the injection it shows the band and the live markers.
5. **LiveChart with a null ghost**: no recorded series or markers; legend entries read "Recorded run (loading), ok" and "Recorded run (loading), failed"; the sentence's second half reads "Recorded run at the same point: still loading."; the aria-label says "recorded run (loading)".
6. **Numbered dots** on the chart carry the milestone's 1-based position in X1's milestones sorted by `at` (all of them, including those off the axis). For the page's milestone list to match, number it the same way.
7. **Pass every second and milestone the page holds.** `placeLiveSeconds` merges duplicates and sorts; order does not matter. Once `fault_injected` arrives, the same seconds move from "now" to injection time on the next render.
8. **Width** follows the parent through `ResizeObserver`; the chart has no card or title of its own. Height is 240px, 200px under a 640px viewport.
9. **`RecentRequestsTable`** takes X2's `samples` as received (newest first) and the X1 milestones; it switches its first column between "Seconds since load start" and "Seconds from fault" by itself.

## 6. Requests to other packages

1. **Owner of `frontend/src/components/data/StatusBadge.tsx`** (later, not for this build): a generic variant taking a label, icon and colour classes, so `DemoBadge` can fold into it (ruling of 8 Dec, item 2).
2. **B2**: number the page's milestone list as in Section 5, item 6.

## 7. Addendum, 9 Dec: review follow-up

Review of 8 Dec accepted the report with one follow-up. Commits: `demo-b3/10` (code, tests, dev notes) and `demo-b3/11` (this addendum and the CC-159 addition). The review named them `demo-b3/9` and `/10`; `demo-b3/9` was already the stop report, so both moved up one.

`demo/b3` up to `demo-b3/9` (`2fe4709`) was fast-forwarded into `main` on the user's request before this review arrived. `demo-b3/10` and `/11` are on `demo/b3` only; `main` has not been touched again.

1. **Copy (review item 3, CC-156).** "No seconds yet." is now "No traffic yet." The numbers table's caption and first column switch: "Transfers per second (0 is now)" and "Seconds (0 is now)" before the injection; "Transfers per second, by second from the fault" and "Seconds from fault" after it. The switch uses the window band's condition (injection known, or no run held). With no run held the chart shows the recorded run alone, aligned at the fault, so the fault-aligned words apply there too. Two new tests: before and after the injection, and the empty message.
2. **Recorded-run markers (review item 4, CC-155).** A recorded marker whose label finds no row did become a numbered dot, numbered 1 to n in the recorded run, which could repeat a live number. Recorded dots now show R1, R2 ... by `t_inj_s` among recorded dots; live dots keep their milestone numbers. LiveChart adds a note when any recorded dot is drawn, for example "Recorded run markers: R1 First fail +14.3 s, R2 First ack +14.3 s." It ends with a full stop, as the other notes do. A recorded dot's `<title>` ends "(R1)". One new test.
3. **Suite (review item 5, CC-159).** The user stopped the preview server and deleted `frontend/b3-preview/`. Afterwards: typecheck clean; two full `npm test` runs, each 55 files and 606 tests passed (603 plus 3 new). No failures in either run.
4. **Section 4 item 3 and Section 5 item 6 now read:** the copy is accepted as reviewed. The numbered dots in Section 5 item 6 are live dots only; recorded dots use R1, R2 ... and are listed in the note under the chart, so B2's milestone list needs no recorded entries.
