# Wallet screens

Status: agreed 26 September 2026. Changes go through a spec change request (see `docs/CC_KICKOFF.md`, Section 9).

This file specifies the ten wallet routes, the rules every screen shares and the outcome model for money-moving requests. Visual rules and components are in `DESIGN.md`. Endpoint IDs (A1, T1, Q3 and so on) refer to the API contract.

The wallet UI is a demo client. It is never part of a measured run, and Section 1.6 describes how it gets out of the way when one starts.

---

## 1. Shared rules

### 1.1 Endpoints used

| ID | Method and path | Reads from |
|---|---|---|
| A1 | `POST /api/accounts` | Primary |
| A2 | `GET /api/accounts/{id}` | Primary |
| T1 | `POST /api/transfers` | Primary |
| T2 | `POST /api/topups` | Primary |
| T3 | `GET /api/transactions/{id}` | Primary |
| Q1 | `GET /api/query/accounts?limit&cursor` | Replica |
| Q2 | `GET /api/query/accounts/{id}` | Replica |
| Q3 | `GET /api/query/accounts/{id}/transactions?direction&limit&cursor` | Replica |
| Q4 | `GET /api/query/transactions/{id}` | Replica |
| Q5 | `GET /api/query/accounts/{id}/summary?month=YYYY-MM` | Replica |
| Q6 | `GET /api/query/accounts/{id}/export.csv?from&to` | Replica |
| Q7 | `GET /api/query/accounts/{id}/recipients?limit=5` | Replica |
| N2 | `GET /api/notifications?account_id&limit&cursor` | Notification DB |
| N3 | `POST /api/notifications/read` | Notification DB |
| L1 | `GET /api/loadgen/status` | No database. Carries `mode` from contract v0.4.0 |
| S1 | `GET /api/status/{service}` | Checks its database |
| X1 | `GET /api/demo/status` | Experiment Control API |
| X2 | `GET /api/demo/live?after_s=<int>` | Experiment Control API (its cache of the Load Generator's feed) |
| X3 | `GET /api/demo/auth` | Experiment Control API, demo key |
| X4 | `POST /api/demo/runs` | Experiment Control API, demo key |
| X5 | `POST /api/demo/runs/current/fault` | Experiment Control API, demo key |
| X6 | `POST /api/demo/runs/current/abort` | Experiment Control API, demo key |
| X7 | `GET /ghosts/{ghost_id}.json` | Static file in the wallet build (`frontend/public/ghosts/`) |

X1 to X6 reach the Experiment Control API, never a wallet database. In the hosted wallet, Vercel rewrites `/api/demo/*` to the control hostname and every other `/api/*` to the wallet hostname (phase plan 11.3), so the UI calls relative paths in both cases.

Types come from the generated OpenAPI file at `src/api/schema.d.ts`. Nobody writes request or response types by hand.

### 1.2 Money

1. Money is a decimal string end to end (`"250.00"`, `"1250.0000"`).
2. Display uses `Intl.NumberFormat("en-MY", { style: "currency", currency: "MYR" })` with 2 fraction digits. It accepts the string directly, so no float conversion happens.
3. Comparisons (amount against balance, amount against the RM 10,000 top-up cap) convert to integer sen with `BigInt`. There is one helper module for this, with unit tests.
4. Amounts sent to the API are formatted to exactly 2 decimals.

### 1.3 Time

1. The API sends `TIMESTAMPTZ` values as ISO 8601 strings.
2. The UI shows local time and puts the UTC value in a tooltip.
3. Relative time ("2 min ago") is only used in the notification list.

### 1.4 Requests

1. Every request uses `AbortSignal.timeout(5000)`. The server's own limits are shorter, so it normally answers with a 503 before the UI gives up.
2. Nothing retries automatically. TanStack Query is configured with `retry: false` for queries and mutations, and `refetchOnWindowFocus: false`.
3. Transfer and top-up IDs are UUIDv4 values from `crypto.randomUUID()`.
4. The API client is `openapi-fetch`, created once and typed from `schema.d.ts`.
5. The demo routes follow items 1 and 2: the same 5 second timeout and no automatic retry. A timed-out X4, X5 or X6 may still have reached the server, so the console never repeats it by itself; X1 shows what happened.
6. The demo key travels only in the `X-Demo-Key` header and only on X3 to X6. It never goes in a URL, a log line or the debug block.

### 1.5 Polling

| What | Interval | Runs | Pauses when |
|---|---|---|---|
| L1 run status | 5s | Always | Never |
| N2 unread count | 30s | Always | Read freeze, tab hidden |
| S1 on `/status` | 5s | On `/status` | Read freeze, tab hidden, route left |
| X1 demo status | 1s | On `/demo` | Tab hidden, route left. Never paused by the read freeze |
| X2 live feed | 1s | On `/demo`, while X1's phase is `warming_up`, `fault_armed`, `observing` or `reporting` | Tab hidden, route left, any other phase. Never paused by the read freeze; the API refuses it outside a demo run anyway |
| Q2 balance | No interval | Fetched on route entry and after a write | |

X2 asks for the seconds after the newest one the page already holds, and omits `after_s` when it holds none (the API then returns every second so far). The API keeps the whole run in memory, so a tab that was hidden fills its gap on the next poll. X1 and X2 are the only requests besides L1 that the read-freeze guard lets through, and the guard tests name both.

Everything else loads on demand.

### 1.6 Read freeze during evaluation runs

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

### 1.7 Read-your-writes

Balance reads come from a replica, which can lag behind the primary.

1. The UI keeps the newest known `{ balance, updated_at }` per account.
2. After T1 it stores `from_balance_after` and `updated_at` from the response.
3. After T2 it stores `balance_after` and `updated_at` (see gap G1 in Section 5).
4. A Q2 response with an older `updated_at` than the stored one is ignored for the balance.
5. A just-created transaction may be missing from Q3 and Q4 for a moment. Section 4.5 covers the receipt case.

### 1.8 Active account

There is no login. The user acts as one account at a time.

1. The shell's account picker sets the active account. The choice is saved in `localStorage` under `vl-active-account`.
2. The picker lists the first 50 accounts from Q1, with a "Find by ID" option that checks an ID with A2.
3. If no account is saved, or the saved one no longer exists (for example after a reseed), the app goes to `/accounts/new` with a note: "Pick an account or open a new one."

Seeded workload accounts can number in the thousands, which is why the picker does not try to list them all.

---

## 2. Outcome model for money-moving requests

Transfers (T1) and top-ups (T2) share one state machine and one outcome component.

### 2.1 States

```
editing -> reviewing -> submitting -> sent
                                    -> rejected   (back to editing with field errors)
                                    -> failed     (no money moved)
                                    -> unknown -> checking -> sent
                                                           -> not_sent
                                                           -> unknown
```

1. The transaction ID is generated when the review dialog opens. A double click on "Send" reuses it, and the server's idempotency rule makes the repeat harmless.
2. `checking` calls T3 on the primary. It never asks the replica, because a lagging replica would wrongly report "not found".
3. `not_sent` means T3 returned 404. The user can send again, and the new attempt reuses the same ID, so a late commit of the first attempt cannot cause a double payment.
4. If T3 itself fails, the state stays `unknown` with "Still can't reach the service. Check again in a moment."
5. Checking is manual. There is no automatic polling of T3.
6. A 409 `IDEMPOTENCY_CONFLICT` on a carried ID (one reused after `not_sent`) enters `unknown`, not `failed`, with the title "Not sent" and its own message (Section 2.2). The earlier attempt with that ID probably committed, so money may have moved.

### 2.2 Classification

This table is the same in dev and prod. Only the amount of detail shown differs (Section 2.3).

| What came back | State | UI |
|---|---|---|
| 201, or 200 for an idempotent repeat, with the same `id` that was sent | `sent` | Success alert, new balance, receipt link |
| 422 `VALIDATION_ERROR`, `SAME_ACCOUNT`, `CURRENCY_MISMATCH`, `INSUFFICIENT_FUNDS` | `rejected` | Field errors on the form |
| 404 `ACCOUNT_NOT_FOUND` | `rejected` | Field error on the recipient |
| 409 `IDEMPOTENCY_CONFLICT` on an ID that was never carried | `failed` | Danger alert. "This transfer ID was already used for a different payment. Start a new transfer." |
| 409 `IDEMPOTENCY_CONFLICT` on a carried ID (after `not_sent`) | `unknown` | Warning alert titled "Not sent". "An earlier attempt with this ID went through after all, so this one was not sent. Check status to see what was paid." with "Check status" |
| 503 `DB_UNAVAILABLE` | `failed` | "Transfer failed. No money moved." |
| 503 `UPSTREAM_UNAVAILABLE` | `failed` | "Transfer failed. No money moved. The account check couldn't run." |
| Timeout (`AbortError` / `TimeoutError`) | `unknown` | Unknown-outcome state with "Check status" |
| No HTTP response at all (`TypeError`, connection reset) | `unknown` | Unknown-outcome state with "Check status" |
| Any other status, or a body without the error envelope | `unknown` | Unknown-outcome state with "Check status" |

The last three rows matter most. A connection can drop after the server committed the transfer, so "no response" never means "no money moved".

IDs are compared without regard to case.

Top-ups use the same rows with their own nouns: "Start a new top-up", and for a carried ID "so this top-up was not added. Check status to see what was added."

### 2.3 Dev and prod mode

The classification never changes between modes. If dev showed a different state, you would be testing a UI that production never runs.

| Flag | Source | Effect |
|---|---|---|
| Debug detail | `import.meta.env.DEV`, overridable with `VITE_DEBUG=true` | Shows the debug block and console logs |
| Mock API | `VITE_API_MOCK=true` | Starts MSW and shows the mock scenario switcher |

The two flags are separate, so dev mode against the local Patroni stack still shows debug detail without mocks.

Debug block (a `<details>` element under every failed, unknown and rejected outcome, and on the error boundary page):

1. Method and path.
2. HTTP status, or "no response".
3. Error kind: timeout, network, envelope code, unparseable body, or id mismatch. For an id mismatch the block also shows the sent ID and the returned ID.
4. `request_id` from the envelope, when present.
5. Transaction ID.
6. Elapsed time in milliseconds.
7. Start time in UTC.
8. A "Copy as JSON" button.

Each request is also logged with `console.groupCollapsed` in debug mode.

Mock scenario switcher (dev toolbar, MSW only), saved in `sessionStorage`:

| Scenario | Behaviour |
|---|---|
| `normal` | Correct responses |
| `slow` | 4 second delay, still under the timeout |
| `timeout` | Never responds, so the 5 second timeout fires |
| `db-unavailable` | Writes, A2 and T3 return 503 `DB_UNAVAILABLE` |
| `upstream-unavailable` | Transfers return 503 `UPSTREAM_UNAVAILABLE` |
| `network-error` | Requests fail with a network error |
| `replica-lag` | Q reads return data with an older `updated_at` |
| `run-active` | L1 returns `running` |
| `demo-active` | L1 returns `running` with `mode` `demo` |

In mock mode, X1 to X6 run a simulated demo run on a compressed clock: Start moves through `preparing` and `warming_up` in a few seconds, Inject fault opens, and the run then passes `observing`, `reporting` and `resetting` with made-up live seconds, milestones and a report. X3 accepts the key `demo`. The existing `timeout` and `network-error` scenarios apply to the demo routes too.

In prod builds, outcomes show only the user-facing text and the transaction ID with a copy button. The ID lets someone match a report against server logs.

### 2.4 Session attempts

Rejected attempts write nothing on the server, so the UI keeps its own list.

1. Failed and unknown attempts are stored in `sessionStorage`, keyed by active account.
2. `/activity` shows them in a "This session" section above the history.
3. An unknown attempt keeps its "Check status" action there, so a reload does not lose it.
4. When a check resolves an attempt to `sent`, it leaves the list and appears in normal history.
5. `not_sent` attempts stay in the list with that status.

---

## 3. Global shell

Present on every route.

1. **Header:** app name (links to `/`), navigation (Home, Activity, Notifications, Status, Demo), active account picker, notification bell with unread count, theme toggle.
2. **Banners** under the header, in this order: run-lock, demo-run, then connection-lost. Run-lock and demo-run never show together.
3. **Main area:** forms max 560px wide, tables max 960px, centred.
4. **Narrow screens (under 640px):** navigation moves into a `<details>` menu. The account picker stays visible.

Connection-lost logic: the banner shows after any read fails with a timeout, network error or 503, and clears on the next successful read. Writes use the outcome model instead.

Demo-run logic: the banner shows while L1 reports `running` with `mode` `demo`, on every route except `/demo`, and links to `/demo`.

X1 and X2 failures never raise the connection-lost banner. They reach a different service, and `/demo` reports them itself (Section 4.10).

---

## 4. Routes

### 4.1 `/` Home

**Purpose:** see the balance and this month's totals, start the two main actions.

**Data:** Q2 (balance), Q5 for the current month (totals), Q3 with `limit=5` (recent activity).

**Layout, top to bottom:**
1. Page header "Home" with the active account's name and ID text.
2. Balance card.
3. Two actions: "Send money" (primary) and "Top up" (secondary).
4. This month card: money in, money out, with a month select (current month and the 5 before it). Money in includes top-ups (G10).
5. Recent activity: 5 rows and a "See all activity" link.

**States:**
| State | Display |
|---|---|
| Loading | Skeletons in the balance card, totals and rows |
| No transactions | "No transactions yet. Top up to add money to this account." with a Top up link |
| Q2 fails | Balance card shows the last known value marked "Last known", or "Balance unavailable" if none |
| Read freeze | Values stay, marked "Paused during experiment run". Actions disabled |

### 4.2 `/send` Send money

**Purpose:** move money from the active account to another account.

**Data:** Q7 (recent recipients), Q1 (picker), A2 (lookup by ID), T1, T3.

**Form:**
1. Recipient. Recent recipients as a row of chips, an account picker, and a "Paste an account ID" field checked with A2 on blur. The active account is excluded.
2. Amount. Amount input. Helper shows the current balance ("Balance RM 1,250.00").
3. Reference. Optional text, max 140 characters.
4. "Review" button (primary).

**Client-side checks before review:** amount above zero, at most 2 decimals, not above the known balance, recipient chosen and not the active account. The server repeats every check and is the one that counts.

**Review dialog:** from, to (name and ID), amount, reference. Buttons "Send RM 250.00" (primary) and "Back". The dialog closes when the request starts, and the outcome shows on the page.

**Outcomes:** per Section 2.2. The sent state shows "Transfer sent", the amount, the recipient, the new balance and a "View receipt" link.

### 4.3 `/topup` Top up

**Purpose:** add money to the active account.

**Data:** T2, T3.

**Form:** amount input with "Max RM 10,000.00 per top-up", then "Review".

**Review dialog:** account, amount. Buttons "Add RM 500.00" and "Back".

**Outcomes:** the same model as sending. The sent state reads "Top-up added" with the new balance.

### 4.4 `/activity` Activity

**Purpose:** browse, search and export history.

**Data:** Q3, Q4 (ID search), Q6 (export).

**Layout:**
1. Page header "Activity" with an "Export CSV" button (secondary).
2. "This session" section, only when session attempts exist (Section 2.4).
3. Tabs: All, Money in, Money out. Money in covers received transfers and top-ups. Money out covers sent transfers (G10).
4. Search field "Transaction ID". Exact match only, it opens the receipt through Q4. Helper: "Paste a full transaction ID."
5. Table: date, counterparty, reference, type badge, amount.
6. Pagination: Previous and Next.

**Pagination:** 20 rows per page. The UI keeps a stack of cursors so Previous works. Changing tabs resets the stack.

**Export:** a dialog with from and to dates, defaulting to the current month. The download is a plain link to Q6. Helper: "Exports up to 10,000 rows. Narrow the dates if you need more."

**States:** skeleton rows while loading, "No transactions yet" when empty, "No money in yet" or "No money out yet" on filtered tabs, "No transaction with that ID" for a failed search.

### 4.5 `/activity/:id` Receipt

**Purpose:** show one transaction in full.

**Data:** route state from the outcome screen if present, otherwise Q4. For an unknown session attempt, T3.

**Content:** description list with type, status badge, amount (signed for the active account), from, to, reference, time, transaction ID with copy.

**Replica lag:** if Q4 returns 404 for a transaction the UI knows was sent, show "This receipt isn't available yet. The records are still catching up." with a "Check again" button. Otherwise show "No transaction with that ID."

### 4.6 `/notifications` Notifications

**Purpose:** read transfer notices for the active account.

**Data:** N2 (list and unread count), N3 (mark read).

**Layout:** page header with "Mark all as read" (secondary), then a list. Each item shows the message, the amount, relative time, and an unread dot. Items link to the receipt. Pagination at the bottom.

**Marking read:** "Mark all as read" calls N3 with the newest notification ID shown. Opening the page does not mark anything read by itself.

**Empty:** "No notifications yet."

### 4.7 `/accounts/new` Open account

**Purpose:** create an account to use in the wallet.

**Data:** A1, and A2 on the primary for Check status.

**Form:** owner name (required, max 80 characters), currency select showing MYR and disabled, with helper "Other currencies aren't available yet." Button "Open account".

**After success:** "Account opened" with the ID and a copy button, and two actions: "Use this account" (sets it active and goes to `/`) and "Top up" (sets it active and goes to `/topup`).

**Unknown outcome:** a timeout, a dropped connection or an unreadable response shows "Status unknown. Check status before opening another account." with "Check status". A 409 on a carried ID shows "Not opened. An earlier attempt with this ID opened the account after all, so this one was not opened. Check status to see the account." with "Check status". Check status calls A2 on the primary with the same ID: 200 shows "Account opened" for that account; 404 shows "Not opened. The service has no record of this account, so it was not opened. You can open it again." and the next attempt reuses the ID; anything else stays unknown with "Still can't reach the service. Check again in a moment." Check status is disabled during a run. "Account opened" after Check status shows the owner name from the A2 response, never from the form. After "Status unknown", the ID is kept through name edits until the account is confirmed opened, by A1 or by Check status. See gap G4 in Section 5.

### 4.8 `/status` System status

**Purpose:** show service health and the database role each service sees. This is the page to have open during a failover demo outside measured runs.

**Data:** S1 for Account, Transaction, Query and Notification. L1 for the Load Generator.

**Layout:** service health panel with one row per service: name, reachable (icon and word), database role (Primary, Replica, Unknown), response time, last checked. Below it, the Load Generator row: Idle, Running (with run ID and end time) or Unreachable.

**Note on the page:** "Checks pause during evaluation runs and continue during demo runs. Use Grafana to watch a run."

### 4.9 Not found and error boundary

1. **`*` Not found:** "Page not found." with a "Go to home" link.
2. **Error boundary:** wraps each route. "This page stopped working." Actions: "Reload" and "Go to home". In debug mode it also shows the error message and stack.

### 4.10 `/demo` Demo console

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
   | Start | phase `idle`, key accepted, no evaluation run | "Enter the demo key to use the controls." / "A run is in progress." / "The cluster is blocked. See the alert below." / "An evaluation run is in progress." |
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

   - `idle` shows every step as not started, with "No run in progress", or with the last run's end reason (DESIGN 10.8 chips). X1's message follows the chip unless the end reason is `completed`: after a completed run the message describes the reset, not the run, and the report card says how the run went.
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

#### 4.10.x Recommend arm (D608 to D610)

1. Arm control: a third option, "Recommend (threshold 0.25)". Helper: "The control plane
   recommends a switchover when the health score reaches 0.25. Anyone with the key can approve
   or decline it within 15 seconds. If nobody decides, nothing happens and Patroni deals with
   any failure itself." While a recommend run is held, the disabled control shows "Recommend".

2. Recommendation card, between the phase card and the live chart. Shown when the arm of the
   held run is recommend.
   - Observing, no recommendation yet: "Waiting for the control plane's recommendation."
   - pending: title "Switchover recommended". Body "The health score reached {score}
     (threshold {theta}) {t} s after the fault." Countdown "{n} s left to decide".
     Buttons "Approve switchover" (danger) and "Decline" (secondary). No confirm dialog.
     Without an accepted key both are disabled with "Enter the demo key to decide."
   - approved: chip "Approved". "Approved {d} s after the recommendation." Then, by
     `switchover`: null "Switchover in progress.", ok "Switchover done.", failed "The switchover
     request failed. Patroni handles any failure itself."
   - declined: chip "Declined". "Declined {d} s after the recommendation. No switchover was
     made; Patroni handles any failure itself."
   - expired: chip "No decision". "Nobody decided within the window, so nothing was done.
     Patroni handles any failure itself."
   - too_late: chip "Too late". "The score reached {theta} {t} s after the fault, too close to
     the freeze to ask for approval. No recommendation was offered."
   - window closed and no recommendation: "The score stayed below {theta}, so no switchover
     was recommended."
   {t} is raised_at minus the injection; {d} is decided_at minus offered_at; {n} is the
   deadline minus now, corrected by the offset between X1's checked_at and the browser clock,
   whole seconds, never below 0.

3. Decision errors (X8): 409 DEMO_WRONG_PHASE, warning "The decision window has closed." plus
   the server's message. 401, 422 and 429 as on the other keyed routes.

4. Recorded run beside a recommend run: the reactive run of the same scenario, captioned
   "Recorded run: reactive arm (no approval)", with the reactive pack figures.

5. Report card, a row "Recommendation": "Approved after {d} s; switchover done",
   "Approved after {d} s; switchover failed", "Declined after {d} s", "No decision within the
   window", "Offered too late ({t} s after the fault)", or "None (the score stayed below
   0.25)". A second row "Raised" with "{t} s after the fault" when there is a recommendation.

6. Chart marker "Recommended" at raised_at.

---

## 5. Contract changes from writing these specs

G1 to G8 were accepted on 26 September 2026. G9 was added the same day while preparing the contract. All nine go into the Pydantic contract in Phase A. G10 was approved at the Checkpoint A review (CC-025).

| ID | Gap | Resolution |
|---|---|---|
| G1 | T2 returns `balance_after` but no `updated_at`, which read-your-writes needs | Add `updated_at` to the T2 response |
| G2 | Q3 rows need a counterparty to display | Add `direction` (`sent`, `received`, `topup`), `counterparty_id` and `counterparty_name` to each row |
| G3 | The bell needs an unread count | Add `unread_count` to the N2 response |
| G4 | A1 has no client-generated ID, so a timeout can create a duplicate account | Add an optional `id` (UUIDv4) with the same idempotency rule as T1 |
| G5 | Q5 month boundaries depend on time zone. A transfer at 07:00 on 1 October in Malaysia is 23:00 on 30 September in UTC | Compute months in `Asia/Kuala_Lumpur` and document it |
| G6 | Q6 cannot tell a plain download link that it cut the export at 10,000 rows | Add a final comment line to the CSV when truncated |
| G7 | S1 response shape is undefined | `service`, `db_reachable`, `db_role` (`primary`, `replica`, `unknown`), `latency_ms`, `checked_at` |
| G8 | L1 must never touch a database, or the read freeze leaks load | State it in the contract and in the Load Generator code |
| G9 | `GET /api/{service}/status` collides with item routes. `/api/transactions/status` matches `/api/transactions/{id}`, so the status route only works if it happens to be declared first | Move S1 to `GET /api/status/{service}` with `service` in `account`, `transaction`, `query`, `notification`. Each service serves its own exact path, and Ingress routes each one by exact match |
| G10 | Activity tabs split by Sent and Received, which leaves top-ups only under All | Tabs become All, Money in, Money out. Q3 `direction` takes `in` (received transfers and top-ups) or `out` (sent transfers). Q5 `money_in` includes top-ups |
