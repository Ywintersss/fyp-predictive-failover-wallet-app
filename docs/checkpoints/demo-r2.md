# Stop report: demo console package R2 (the console's recommend arm)

Date: 2026-12-12. Prompt: R2 in `claude/CC_Prompts_Demo_Recommend.md` v1.0 (D608 to D610), with the user's rulings of 12 Dec on the conflict list (items 1 to 11). Branch `demo/r2` in worktree `D:\Projects\FYP\wallet-app-r2`, from `main` at `0f05662`. Dev notes: `docs/dev-notes/demo-r2.md`, CC-210 to CC-221.

## 1. State at the start

- `git worktree list`: the main checkout on `main` (`0f05662`), `D:/Projects/FYP/wallet-app-r0` on `demo/r0` (`9cae1e3`, merged), and `demo/r2` created here.
- Preconditions: tag `contract-v0.6.0` on `main` and on GitHub (R0 merged and pushed); B2 follow-up 1 on `main` as `demo-b2/23` to `/25` (no `demo/b2-f1` branch exists; confirmed by the user); the SCREENS addendum on local `main` as `0f05662` (not pushed; the user ruled that enough).
- The addendum commit `0f05662` was made by Claude Code at the user's explicit request in this session, byte for byte from Section 1 of the prompts file; spec files are otherwise read-only for Claude Code.
- Baseline on `main` with the v0.6.0 `openapi.json` and the old `schema.d.ts`: 67 test files, 803 tests, 802 passed, 1 failed (`src/api/schema.test.ts`, the stale generated schema, expected until `gen:api`); typecheck clean.
- CodeGraph is not initialized for this repository; the conflict pass used file reads.

## 2. What was built

| Commit | What |
|---|---|
| `355163d` demo-r2/1 | `gen:api` for contract 0.6.0; labels `Recommend`, "Control plane recommended a switchover", short "Recommended" (CC-210, CC-211) |
| `789aa27` demo-r2/2 | X8 in `client.ts` (`kind: "decision"`), the closed-window 409 alert (CC-212) |
| `697e957` demo-r2/3 | Arm control: third option "Recommend (threshold 0.25)", its helper, Start sends `recommend` (CC-213) |
| `69a856b` demo-r2/4 | `RecommendationChip`: Approved and Declined info, No decision muted, Too late warning, no success colour (CC-214) |
| `ae21cc2` demo-r2/5 | `recommendation.ts` and `RecommendationCard.tsx`: every state and string, the countdown with the `checked_at` offset, the X8 buttons (CC-215, CC-216) |
| `24faacf` demo-r2/6 | Recorded run and figures for recommend (reactive, fixed caption), report header, two columns and two rows, the card placed on the page, the page's ghost ID (CC-217, CC-218) |
| `f11b6f8` demo-r2/7 | Mock recommend run and decision route (CC-219) |
| `e1be5e8` demo-r2/8 | End-to-end mock flow test: approve, decline, expiry (CC-220) |
| `3f7ec5a` demo-r2/9 | Dev notes CC-210 to CC-221 |
| demo-r2/10 | This stop report |

Prompt build items to commits: 1 in /1; 2 in /2; 3 in /3; 4 in /4 (chips), /5 (card) and /6 (placement); 5 and 6 in /6; 7 in /1 (the short label; the marker draws through B3's existing code); 8 in /7; 9 in every commit plus /8.

Files changed: only R2's owned files, plus `frontend/src/pages/DemoPage.tsx` and `DemoPage.test.tsx` for the two changes ruling 1 allows. `frontend/src/test/guards.test.ts` is unchanged: every check passed without it (ruling 10). `frontend/src/demo/accounts.ts` unchanged. No dependency added. No raw hex, no `dark:`, no `Number(` (the guards pass).

## 3. Tests

| Check | Before (`main` `0f05662`) | After (`demo/r2`) |
|---|---|---|
| `npx vitest run` | 67 files, 803 tests: 802 passed, 1 failed (stale schema, expected) | 71 files, 887 tests: 887 passed |
| `npm run typecheck` | clean | clean |
| `npm run build` | builds; chunk 502.27 kB, over-500 kB warning | builds; chunk 509.75 kB, same warning (CC-221, not new) |

New test files: `demo/recommendation.test.ts` (25), `demo/RecommendationCard.test.tsx` (20), `demo/LiveChartCard.test.tsx` (2), `demo/recommendFlow.test.tsx` (3). Extended: `alerts.test.ts`, `client.test.ts`, `ControlsCard.test.tsx`, `ReportCard.test.tsx`, `logic.test.ts`, `components/demo/chips.test.tsx`, `components/demo/index.test.ts`, `mocks/demoHandlers.test.ts`, `pages/DemoPage.test.tsx`.

Covered: each card state and string (waiting, none, pending, approved with switchover null/ok/failed, declined, expired, too_late, no card for other arms, kept at idle); the countdown with a fake clock, ticking, at 0 with both buttons disabled, and corrected by a 3 s clock offset; X8's 202 (shown at once, buttons wait for the next poll) and each error (409 with the server's message, 401 forgetting the key, 429, 422 no answer, timeout never repeated); the key only in the header; the freeze disabling both buttons; the arm control's three options, Start with `recommend`, and the disabled "Recommend (threshold 0.25)" selected while a run is held, with its helper; the reactive ghost and figures for recommend, never a `*-recommend.json` request; the report's header, two columns, and the "Recommendation" and "Raised" rows for every outcome; the chips' words and colours with no success class; the mock's approve, decline, expiry, abort while pending, 409s and 422; the mock flow end to end on the full page, run three times in a row.

TDD: each step ran RED first (3, 8, 3, 5 failing; collection errors for the two new modules; 8 and 8 failing). Three test faults were found and fixed in the tests (CC-215 a duplicated fixture, CC-216 a missing `ToastProvider`, CC-220 a clock race and a stacked marker label).

## 4. Deviations

1. `components/demo/index.test.ts` caps short labels at 11 characters instead of 10, for the spec's "Recommended" (CC-211).
2. Build items 4 (placement), 5 and 6 are one commit, `demo-r2/6`, because they share `ReportCard.tsx` and `DemoPage.tsx` (CC-218).
3. The mock's decision route checks "already sent" before "closed"; R1's order may differ (same 409 code and alert either way) (CC-219).

Nothing else differs from the addendum or the rulings.

## 5. Commands for the user

Run in `D:\Projects\FYP\fyp-predictive-failover-wallet-app` (the checkout on `main`):

```
git merge --ff-only demo/r2
git push origin main
```

The push carries `0f05662` (the SCREENS addendum) and the ten `demo-r2/*` commits. Check first with `git log --oneline origin/main..main`. No tag. GitHub Actions: none (the only workflow, `wallet-services-image.yml`, filters on `services/**` and `contract/**`; nothing there changed). Vercel builds the production domain from `main` as B1 set it up.

Then check on https://fyp-predictive-failover-wallet-app.vercel.app/demo:
- `/demo` loads; the Controls card's Arm row shows three options: Reactive, Proactive (threshold 0.25), Recommend (threshold 0.25).
- Pick Recommend (without Start): the helper text appears under the arm row, and the live chart card shows "Recorded run: reactive arm (no approval)" instead of "Compare with".
- Mock mode is untouched in production: the dev toolbar and mock key do not appear there.

## 6. Facts for the next package (R3)

What the page shows on a recommend run, top to bottom: Controls, Phases, the recommendation card, Transfers per second, Your transfers, Report (after the run), Recent requests.

| X1 state | Card | Buttons |
|---|---|---|
| preparing to observing, no recommendation | "Waiting for the control plane's recommendation." | none |
| `recommendation.state` pending | Title "Switchover recommended"; "The health score reached {score 3 dp} (threshold 0.25) {t} s after the fault."; "{n} s left to decide" | "Approve switchover" (danger), "Decline"; disabled without the key ("Enter the demo key to decide."), at 0 s, and from a 202 until the next X1 poll |
| approved, switchover null | Chip "Approved"; "Approved {d} s after the recommendation."; "Switchover in progress." | gone |
| approved, ok / failed | "Switchover done." / "The switchover request failed. Patroni handles any failure itself." | gone |
| declined | Chip "Declined"; "Declined {d} s after the recommendation. No switchover was made; Patroni handles any failure itself." | gone |
| expired | Chip "No decision"; "Nobody decided within the window, so nothing was done. Patroni handles any failure itself." | gone |
| too_late | Chip "Too late"; "The score reached 0.25 {t} s after the fault, too close to the freeze to ask for approval. No recommendation was offered." | none |
| `window_closed` and no recommendation | "The score stayed below 0.25, so no switchover was recommended." | none |

- `{t}` is `raised_at` minus the `fault_injected` milestone; `{d}` is `decided_at` minus `offered_at`; both to 0.1 s. `{n}` is `deadline` minus (browser now + offset), where the offset is X1's `checked_at` minus the browser time each status arrived; whole seconds, rounded up, never below 0. A countdown that disagrees with demo-run.log by more than about 1 s points at the offset or at X1's poll lag.
- Chips: Approved and Declined are the same info colour; No decision muted; Too late warning.
- A 409 on the decision shows the warning "The decision window has closed." with the server's message under it, plus the debug block.
- The chart marks the recommendation "Recommended" at `raised_at`; with several markers close together the label becomes a numbered dot whose tooltip says "This run: Recommended, +{t} s from the fault".
- The report for a recommend run: header "Recommend, threshold 0.25, switchover on approval"; columns "This run (live estimate)" and "Reactive, evaluation"; extra rows "Recommendation" (for example "Approved after 10.2 s; switchover done", "Declined after 2.1 s", "No decision within the window", "None (the score stayed below 0.25)") and "Raised" ("16.2 s after the fault").
- The recorded run on the chart and in the report is always the reactive run of the same scenario; the browser never asks for a `*-recommend.json` file.
- The card stays at idle after the run with its final state while X1 still names the arm, until the next Start.

What to press and when:
- After Inject fault, wait for the card to change from "Waiting..." to "Switchover recommended" (expected near injection + 16 to 20 s on slow-then-crash, plus R1's raised-to-offered lag).
- Approve or Decline any time while "{n} s left to decide" is above 0. One press: the button shows its spinner, then both stay disabled until the next poll, then the card switches to the chip.
- To let it expire, press nothing until "0 s left to decide"; the card then shows "No decision".

## 7. Requests to other packages

1. R3 (Part D run 2): the probe "after the approval, the user presses Decline once" cannot be done from the page. Once X1 shows `approved`, the card has no buttons, and between the 202 and the next poll both buttons are disabled. The 409 "A decision was already sent." is covered by R1's tests and by R2's mocked UI test only. R3 should drop that probe or run it outside the page, within its own rules.
2. R1: none. The page reads `status.recommendation` and `report.recommendation` as v0.6.0 defines them, and expects theta 0.25 in X1 for recommend.
