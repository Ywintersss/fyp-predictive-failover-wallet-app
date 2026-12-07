# Spec change request: demo console (SCREENS.md and DESIGN.md)

Version 0.2 draft for approval, 7 Dec 2026, "wallet live demo console, build phase" chat. Version 0.2 follows B0's stop report: the live poll omits `after_s` on its first call, error responses are named by their contract codes (`DEMO_BUSY` and so on), and the three control routes return `DemoStatus` with their 202.

This request changes the two spec files for the demo console in `claude/FYP_Part2_Demo_Console_Phase_Plan.md` v1.0 (Sections 11.1 to 11.5). Packages B1, B2 and B3 build against it. Claude Code does not edit spec files on its own, so the approved text goes in as one commit before B1 starts (Part 4 says how).

The blocks were written against the Claude.ai project copies of `SCREENS.md` and `DESIGN.md`, both marked "agreed 26 September 2026". If the repository copies have changed since, each block still names the section it replaces or follows, and untouched text stays as the repository has it.

---

## Part 0. Points for approval

The plan settles most of the console. These eight points are choices this request makes where the plan says nothing or could be read two ways.

1. **"L1 unknown" means no answer yet, not a failed answer.** D368 says the wallet freezes while L1 is unknown, and the register's text of D368 (Volume 5 v1.1) adds that a failing L1 still counts as idle (D32). This request reads "unknown" as "no L1 answer has arrived since the page loaded". B1 checks what `runStatus.tsx` does today and reports any difference before changing it.
2. **Endpoint IDs X1 to X7** for the demo routes and the recorded-run files. "D", "E" and "C" are taken by decisions, the EKS session and package C1.
3. **A demo-run banner.** While L1 reports a demo run, every page shows an info banner that links to `/demo` and warns that transfers may fail. The plan has no banner. Without one, a supervisor on `/send` sees failures with no explanation.
4. **The own-transfer lane sends without a review dialog.** One press sends one transfer of the amount shown. A review step would slow the demo down, and the lane only moves money between the three seed accounts. Outcomes still follow Section 2.2 exactly, including "Check status" for unknown ones. One transfer at a time per browser.
5. **The lane's attempts stay in the lane.** They do not enter `/activity`'s "This session" list, which is keyed by the active account. The lane does not use or change the active account.
6. **The chart compares with the other arm by default, and a select switches to the same arm.** D361 says the other arm's recorded run is replayed beside the live one. The same-arm run is the better check that the live run behaved like the evaluation, so the select offers it as well. All four files load once per visit anyway.
7. **Before the injection is known, 0 on the chart means "now".** The recorded run is aligned at injection, and the live run has no injection time until the netem-seen stamp arrives. Until then the live curve slides so its newest second sits at 0. When the stamp arrives, the curve snaps to the true offset. At the moment of injection "now" and "injection" are the same instant, so the snap is small: about the time the stamp took to arrive.
8. **Abort asks for confirmation; Inject fault does not.** Abort ends the run and starts a two-minute reset that cannot be undone. Inject fault is the step the presenter is waiting to take, it works only once, and a dialog at that moment costs time on stage.

---

## Part 1. SCREENS.md

### S1. Section 1.1, endpoint table: add seven rows after S1, and amend L1

Replace the L1 row with:

| L1 | `GET /api/loadgen/status` | No database. Carries `mode` from contract v0.4.0 |

Add after the S1 row:

| X1 | `GET /api/demo/status` | Experiment Control API |
| X2 | `GET /api/demo/live?after_s=<int>` | Experiment Control API (its cache of the Load Generator's feed) |
| X3 | `GET /api/demo/auth` | Experiment Control API, demo key |
| X4 | `POST /api/demo/runs` | Experiment Control API, demo key |
| X5 | `POST /api/demo/runs/current/fault` | Experiment Control API, demo key |
| X6 | `POST /api/demo/runs/current/abort` | Experiment Control API, demo key |
| X7 | `GET /ghosts/{ghost_id}.json` | Static file in the wallet build (`frontend/public/ghosts/`) |

Add under the table:

X1 to X6 reach the Experiment Control API, never a wallet database. In the hosted wallet, Vercel rewrites `/api/demo/*` to the control hostname and every other `/api/*` to the wallet hostname (phase plan 11.3), so the UI calls relative paths in both cases.

### S2. Section 1.4, Requests: add two items

5. The demo routes follow items 1 and 2: the same 5 second timeout and no automatic retry. A timed-out X4, X5 or X6 may still have reached the server, so the console never repeats it by itself; X1 shows what happened.
6. The demo key travels only in the `X-Demo-Key` header and only on X3 to X6. It never goes in a URL, a log line or the debug block (the block shows `X-Demo-Key: [redacted]`).

### S3. Section 1.5, Polling: replace the table

| What | Interval | Runs | Pauses when |
|---|---|---|---|
| L1 run status | 5s | Always | Never |
| N2 unread count | 30s | Always | Read freeze, tab hidden |
| S1 on `/status` | 5s | On `/status` | Read freeze, tab hidden, route left |
| X1 demo status | 1s | On `/demo` | Tab hidden, route left. Never paused by the read freeze |
| X2 live feed | 1s | On `/demo`, while X1's phase is `warming_up`, `fault_armed`, `observing` or `reporting` | Tab hidden, route left, any other phase. Never paused by the read freeze; the API refuses it outside a demo run anyway |
| Q2 balance | No interval | Fetched on route entry and after a write | |

Add under the table:

X2 asks for the seconds after the newest one the page already holds, and omits `after_s` when it holds none (the API then returns every second so far). The API keeps the whole run in memory, so a tab that was hidden fills its gap on the next poll. X1 and X2 are the only requests besides L1 that the read-freeze guard lets through, and the guard tests name both.

### S4. Section 1.6: replace the whole section

#### 1.6 Read freeze during evaluation runs

L1 reports `state`, `run_id`, `ends_at`, `checked_at` and, from contract v0.4.0, `mode` (`evaluation`, `demo`, or null while idle). The wallet decides from it as follows:

| L1 | Wallet |
|---|---|
| No answer yet since the page loaded | Frozen until the first answer |
| `state` `idle` | Normal |
| `state` `running` and `mode` exactly `"demo"` | Normal, with the demo-run banner (Section 3) |
| `state` `running` and `mode` `evaluation`, null, missing, or any other value | Frozen |
| The L1 request fails | Treated as idle. A generator that cannot answer is not driving a run. `/status` shows it as unreachable |

While frozen:

1. All requests stop except L1, and X1 and X2 on `/demo`. That includes polling, route-entry fetches and "Check status".
2. Send, top-up, open-account and the demo lane's send are disabled, with the run-lock banner explaining why.
3. Data already on screen stays visible, marked "Paused during experiment run".
4. A write already in flight is allowed to finish.
5. When L1 stops reporting an evaluation run, the banner clears and the current route refetches once.

A demo run never freezes the wallet. Supervisors can send money while the fault is on, and that is the point of the console.

Why `mode` and not a switch: D198 rejected a demo switch because nothing would prove it was off during the evaluation runs. `mode` is set per run by the Load Generator, and anything other than exactly `"demo"` freezes, so an evaluation run, or an older Load Generator that sends no `mode`, still freezes the wallet (D368).

The methodology states that the run lock is advisory. The real guarantee is procedural: the wallet is not used during measurement.

### S5. Section 2.3, mock scenario table: add one row and a note

| `demo-active` | L1 returns `running` with `mode` `demo` |

Add under the table:

In mock mode, X1 to X6 run a simulated demo run on a compressed clock: Start moves through `preparing` and `warming_up` in a few seconds, Inject fault opens, and the run then passes `observing`, `reporting` and `resetting` with made-up live seconds, milestones and a report. X3 accepts the key `demo`. The existing `timeout` and `network-error` scenarios apply to the demo routes too.

### S6. Section 3, Global shell: amend items 1 and 2, add one item

1. **Header:** app name (links to `/`), navigation (Home, Activity, Notifications, Status, Demo), active account picker, notification bell with unread count, theme toggle.
2. **Banners** under the header, in this order: run-lock, demo-run, then connection-lost. Run-lock and demo-run never show together.

Add after the connection-lost paragraph:

Demo-run logic: the banner shows while L1 reports `running` with `mode` `demo`, on every route except `/demo`, and links to `/demo`.

X1 and X2 failures never raise the connection-lost banner. They reach a different service, and `/demo` reports them itself (Section 4.10).

### S7. Section 4.8, `/status`: replace the note

**Note on the page:** "Checks pause during evaluation runs and continue during demo runs. Use Grafana to watch a run."

### S8. New Section 4.10 `/demo` Demo console (after 4.9)

#### 4.10 `/demo` Demo console

**Purpose:** run one failover live, with the presenter and both supervisors watching and sending their own transfers, and compare it with the recorded evaluation run.

**Data:** X1 to X7, T1 and T3 (lane), Q2 (lane balance), L1 (through the shell).

**Access:** no active account needed, and the page does not change it. Anyone can watch and use the lane. Start, Inject fault and Abort need the demo key.

**Layout, top to bottom:**

1. **Page header** "Demo console". Description: "Run a failover live and compare it with the recorded evaluation run."

2. **Controls card.**
   - Demo key field (DESIGN 10.8). "Check key" calls X3. 204: the field shows "Key accepted" and the key is kept in `sessionStorage` under `vl-demo-key` through `lib/storage.ts`. 401: "Key not accepted. Check it and try again." 429: "Too many wrong keys. Try again in a minute." "Forget key" clears it. A 401 from X4 to X6 also clears the stored key.
   - Scenario, a segmented control: "Slow then crash" and "Slow, then recovers". Helper for the first: "The primary slows down, freezes 45 s later and is killed." For the second: "The primary slows down for 120 s and recovers by itself. A failover here is a false failover."
   - Arm, a segmented control: "Reactive" and "Proactive (threshold 0.25)".
   - From Start until the phase is `idle` again, both controls are disabled and show the running run's scenario and arm from X1, not this browser's earlier choice. Every viewer sees the same run.
   - Buttons: Start (primary), Inject fault (danger), Abort (secondary).

   | Button | Enabled when | Reason line when disabled |
   |---|---|---|
   | Start | phase `idle`, key accepted, no evaluation run | "Enter the demo key to use the controls." / "A run is in progress." / "The cluster is blocked. See the alert above." / "An evaluation run is in progress." |
   | Inject fault | X1 `fault_enabled`, key accepted | "Inject fault opens after warm-up." (before `fault_armed`) / "The fault has been injected." (after) |
   | Abort | phase `preparing` to `reporting`, key accepted | "Nothing to abort." / "The cluster is resetting." |

   - While the phase is `fault_armed`, a line under Inject fault reads "Inject the fault by {time} or the run stops by itself ({n} s left)", from `fault_deadline`.
   - Abort opens a dialog: "Abort this run? The load stops, the fault is removed and the cluster resets. This takes about 2 minutes." Buttons "Abort run" (danger) and "Keep running".
   - X4, X5 and X6 answer 202 with a `DemoStatus`. The page shows it at once, and the next X1 poll replaces it.

   Errors arrive in the contract's standard envelope; the code decides the alert:

   | Response | Inline alert |
   |---|---|
   | 409 `DEMO_BUSY` | Warning. "Another run is in progress. Wait for it to finish." |
   | 409 `DEMO_WRONG_PHASE` | Warning. "The fault can't be injected now." plus the server's message |
   | 409 `DEMO_NOT_RUNNING` | Warning. "There is no run to abort." |
   | 503 `DEMO_BLOCKED` | Danger. "The cluster needs manual recovery before the next run." plus the server's message, which names what it found |
   | 401 `DEMO_BAD_KEY` | Danger. "Key not accepted. Check it and try again." |
   | 429 `DEMO_RATE_LIMITED` | Warning. "Too many wrong keys. Controls unlock in a minute." |
   | Timeout, no response, any other status or code (a 422 included), or a body that is not the envelope | Warning. "No answer from the control API. Check the phase list before pressing again." |

3. **Phase step list** (DESIGN 10.8). Six steps in order, with the current one marked and the time it has run:

   | Phase | Step label | Line under it |
   |---|---|---|
   | `preparing` | Preparing | Checking the cluster, resetting the data, 60 s of quiet. About 2 min |
   | `warming_up` | Warming up | Load running. Waiting for 6 control-plane checks. About 70 s |
   | `fault_armed` | Ready for fault | Press Inject fault |
   | `observing` | Fault on | Watching for 83 s from the moment the fault reached the primary |
   | `reporting` | Reporting | Stopping the load and reading the results |
   | `resetting` | Resetting | Restoring the cluster for the next run. About 2 min |

   - `idle` shows every step as not started, with "No run in progress", or with the last run's end reason (DESIGN 10.8 chips) and X1's message.
   - `blocked` shows the danger alert from the table above in place of the list, with "The console checks again every 30 s."
   - Phase changes are announced through a polite live region: "Phase: Fault on".
   - **Milestones** sit under the steps as a list, sorted by time, not by arrival: label, local time, and seconds from injection (`+12.4 s`, `-3.0 s`, or blank until the injection is known). This list is also the chart's text alternative for the markers.

   | Kind | Label |
   |---|---|
   | `load_started` | Load started |
   | `fault_ready` | Fault ready |
   | `fault_pressed` | Fault pressed |
   | `fault_injected` | Fault reached the primary |
   | `act` | Control plane acted |
   | `primary_frozen` | Faulted member frozen (in a proactive run it is usually a replica by then, because the switchover came first) |
   | `promotion` | New primary promoted |
   | `first_failed_write` | Recovery clock starts (first failed transfer). It is timed when that transfer finished, so a faster failure sent after it can show as a red bar up to about 2 s earlier |
   | `first_ack_after_promotion` | First transfer after promotion |
   | `window_closed` | Window closed |
   | `load_stopped` | Load stopped |

   On EKS some milestones (the act, the freeze) arrive several seconds late because they are read through `kubectl exec`. They are placed by their own time when they arrive.

4. **Live chart** (DESIGN 10.8). Card titled "Transfers per second".
   - The live run's transfers ok and failed per second from X2, and the recorded run from X7 on the same axes, aligned at injection.
   - "Compare with" select: the other arm's recorded run (default) or the same arm's. The ghost ID is `<scenario>-<arm>`, for example `slow-then-crash-reactive`.
   - Live seconds are placed on the chart's axis as follows. Once X1 has a `fault_injected` milestone: `t_inj = t_s + (load_started.at - fault_injected.at)` in seconds, rounded to the whole second. Before that: `t_inj = t_s - newest t_s`, so the newest second sits at 0, and the card shows "0 is now until the fault reaches the primary."
   - Before Start, the chart shows the recorded run only, with "Start a run to see live traffic."
   - Under the chart, one line in words: "Last 10 s: this run {ok} ok, {failed} failed. Recorded run at the same point: {ok} ok, {failed} failed." A `<details>` "Show the numbers" holds the per-second table.

5. **Your transfers** card (the lane).
   - "Your account" select: Account 998, 999, 1000 (seed accounts, D374; IDs from `frontend/src/demo/accounts.ts`). Saved in `sessionStorage` under `vl-demo-lane-account`.
   - "Send to" select: the other two.
   - Amount input, default "1.00", same rules as `/send`.
   - "Send" button. One press sends one T1 with a fresh UUIDv4; no review dialog. Disabled while this browser's previous attempt is in flight, and during the read freeze.
   - The selected account's balance (Q2), fetched on entry and after each send, with "As of". The Load Generator also touches these accounts about every 14 s, so the balance moves between sends.
   - Attempts list, newest first, this browser only: time, seconds from injection when known, to, amount, outcome badge, elapsed ms. Outcomes follow Section 2.2. An unknown attempt keeps "Check status" (T3 on the primary). Kept in `sessionStorage` under `vl-demo-lane`, at most 50 rows. They do not appear in `/activity` (Section 2.4 is unchanged).
   - Helper: "Your transfers go through the same services as the load, so they fail when the load fails."

6. **Report** card, while X1 carries a report (kept until the next Start).
   - Header line: scenario, arm (with "threshold 0.25" or "control plane logging only"), outcome chip, run ID as ID text.
   - A table with three columns: "This run (live estimate)", "{Arm}, evaluation" and "{Other arm}, evaluation". Rows: failed transfers in the window, time to recovery, first failed transfer (seconds from injection), first transfer after promotion (seconds from injection), promoted member. Each evaluation cell shows the results-pack figure with its statistic and n ("19.460 s, mean, n 5") and, on a second line, the recorded run's own value ("Recorded run 038d: 19.277 s").
   - Note under the table: "Live estimates come from the Load Generator's records during the run. The evaluation figures come from the full analysis and are the ones the report uses."
   - An aborted run, or one ended by a failed gate or an error, has no report. The step list's end reason and message say why.

7. **Recent requests**: a data table of X2's 20 latest samples, newest first. Columns: seconds from injection (or since load start before injection), operation ("Transfer", "Balance read"), outcome chip (DESIGN 10.8), latency in ms ("n/a" when there is none). Caption "Latest 20 requests from the Load Generator". Not a live region; it changes every second.

**States:**

| State | Display |
|---|---|
| X1 has not answered since entry | Skeleton steps and "Connecting to the control API" |
| X1 fails (timeout, no response, 5xx, non-JSON body such as a challenge page) | Warning alert "Lost contact with the control API. Showing the last state received." The last state stays. Start and Inject fault are disabled. Abort stays enabled if the last known phase allowed it. A failed poll never counts as `idle` |
| X2 answers 404 `DEMO_NOT_RUNNING` at a phase edge | Ignored. The last data stays |
| Watching without a key | Everything visible. Controls disabled with their reason lines |
| Evaluation run in progress | X1 still polls, so the page stays current. Start and the lane are disabled with "An evaluation run is in progress." |
| Two people press at once | The second gets a 409, shown inline. Neither browser repeats anything |
| Mock mode | The simulated run of Section 2.3 |

If nobody can reach the API mid-run, the run still ends safely: the load stops by itself after 420 s, Chaos Mesh removes the fault at its set duration, and a frozen primary is always killed (phase plan 5.3 item 5).

---

## Part 2. DESIGN.md

No new tokens. Everything below uses the semantic tokens already in Section 3.2, through Tailwind utilities, including `stroke-*` and `fill-*` for SVG.

### DS1. Section 10.7, Failover states: add one row

| Demo-run banner | Info banner. "A demo run is in progress. Transfers may fail or time out while the fault is on." Link "Open the demo console" to `/demo`. Not shown on `/demo` |

### DS2. New Section 10.8 Demo console (after 10.7)

#### 10.8 Demo console

| Component | Rules |
|---|---|
| Secret field | For the demo key. `type="password"`, `autocomplete="off"`, `spellcheck="false"`. An icon button "Show key" toggles visibility with `aria-pressed`. Once accepted, a success line with icon: "Key accepted". Never filled from a URL. The value never reaches the debug block or the console |
| Phase step list | `<ol>`, one `<li>` per step, `aria-current="step"` on the current one. Each step: a state with icon plus word ("Done", "Now", "Next"), the label in `label-md`, the line under it in `body-sm fg-muted`, and for the current step the time it has run (`1:42`, tabular numerals). The current step has a 2px `accent` left edge, one of lime's allowed small surfaces. A row of six at 960px and wider, a vertical list below that |
| Live chart | Inline SVG, no chart library. Width follows the card; height 240px, 200px under 640px. Section 10.8.1 has the details |
| Report table | The Data table component with a header column. Each evaluation figure carries its statistic and n in `body-sm fg-muted` under the value. Live estimates are labelled "live estimate" in the column header, never only by position |
| Phase chip | Status badge. `idle` "No run" (`bg-muted`, `fg`); `preparing` "Preparing", `warming_up` "Warming up", `reporting` "Reporting", `resetting` "Resetting" (info); `fault_armed` "Ready for fault" (`accent-subtle`, `accent-text`); `observing` "Fault on" (warning); `blocked` "Blocked" (danger) |
| Run outcome chip | `failover` "Failover" (info); `false_failover` "False failover" (warning); `no_failover` "No failover" (`bg-muted`, `fg`). Colour does not say whether the outcome was right: a failover is right for slow then crash and wrong for slow, then recovers |
| End reason chip | `completed` "Completed" (success); `aborted` "Aborted" (warning); `gate_failed` "Gate failed" (warning); `error` "Error" (danger) |
| Request outcome chip | `ack` "Acknowledged" (success); `rejected` "Rejected" (`bg-muted`, `fg`); `timeout` "Timed out" (warning); `conn_error` "No connection" (warning); `server_error` "Server error" (danger). As in the outcome model, no response means unknown, so it is warning, not danger |
| Lane attempts | Reuse the Status badge kinds: Sent, Failed, Unknown, Not sent |

The demo console uses the danger button for Inject fault and for "Abort run" in the dialog. Start is the page's one primary button (Section 7, rule 3).

#### 10.8.1 Live chart

1. **Axes.** x is seconds from injection, -60 to +90, ticks every 15 s (every 30 s under 640px), titled "Seconds from fault (0 = fault reached the primary)". y is transfers per second, from 0 to the larger of 40 and the data's maximum rounded up to 10, ticks every 10. Axis lines and ticks use `border-input` (they carry meaning, 3:1). Grid lines use `border`. Tick labels are `label-sm fg-muted` with tabular numerals.
2. **Series.** Each differs by line style or fill pattern as well as colour:

   | Series | Mark | Token |
   |---|---|---|
   | This run, ok | Solid 2px line | `stroke-accent` |
   | This run, failed | Solid bar per second, 1px gap | `fill-danger-fill` |
   | Recorded run, ok | Dashed 2px line (6 4) | `stroke-fg-muted` |
   | Recorded run, failed | Outlined bar with a 1px diagonal hatch | `stroke-fg-muted` |

3. **Measured window.** A `bg-muted` band from 0 to +83.041 s, labelled "Measured window, 83 s" at the top. Drawn only once the injection is known.
4. **Now.** A 1px `fg` vertical line labelled "Now" while a run is between `warming_up` and `reporting`.
5. **Milestones.** A full-height 1px vertical line per milestone, solid `stroke-fg` for this run and dashed `stroke-fg-muted` for the recorded run, with a short label above in `label-sm` ("Promoted", "Acted", "Frozen"). Labels stack in up to three rows; past that a numbered dot stands in, matched to the milestone list on the page. Each marker has a `<title>`.
6. **Legend.** HTML above the SVG, one entry per series, each with a swatch drawn in its own line style or pattern and a word.
7. **Accessibility.** The SVG has `role="img"` and an `aria-label` that names both runs and the current phase. The sentence and the "Show the numbers" table on the page (SCREENS 4.10) carry the data.
8. **Motion.** None. Each update replaces the paths.
9. **Common mistakes for this component.** Plotting X2's `t_s` (seconds since load start) as seconds from injection. Using `var(--vl-...)` primitives or hex in SVG attributes instead of the utilities. Telling ok from failed by colour alone.

### DS3. Section 13, Common mistakes: add two items

10. **Treating a failed demo poll as idle.** On `/demo` a failed X1 keeps the last state and says contact was lost. Showing "No run" while a fault is on would invite a second Start.
11. **Calling a live estimate a result.** Live figures on `/demo` are labelled "live estimate". Only the results pack's figures, each with its statistic and n, are results.

---

## Part 3. What each package takes

| Package | Takes |
|---|---|
| B1 | S4 (freeze rule and its table), S3 (the guard exemptions for X1 and X2), S5 (`demo-active`), the demo-run banner from S6 and DS1. Point 1 of Part 0: report what the code does with no L1 answer before changing it |
| B2 | S1, S2, S6 (nav entry), S7, S8 except the chart's drawing, DS2 except 10.8.1, DS3 item 10. The simulated run in S5 lives in `demoHandlers.ts` |
| B3 | DS2's 10.8.1, the chip kinds in DS2, the recent requests table in S8 item 7, DS3 item 11 |

Two file overlaps the plan's ownership table does not settle yet, to resolve in the briefs: the demo-run banner (which file holds the shell's banners, B1 or B2) and the chip kinds (a shared badge component, or B3's own).

---

## Part 4. Applying it

Once approved, the text in Parts 1 and 2 goes into the repository's `SCREENS.md` and `DESIGN.md` as one commit on `main`, alone: `docs: spec change request, demo console`. Either the user applies it by hand, or B1's first commit applies it verbatim with the brief saying so explicitly. B1 and B2 start after that commit.
