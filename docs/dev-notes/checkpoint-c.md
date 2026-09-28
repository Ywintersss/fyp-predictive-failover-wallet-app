# Implementation notes: Phase C (screens)

### CC-041 · Dependency added · Phase C · 2026-09-27
- **What:** `msw` 2.15.0 as a dev dependency with an exact pin (brief 5.2). `npx msw init public --save` generates `public/mockServiceWorker.js` and records `"msw": { "workerDirectory": ["public"] }` in `package.json`. The worker file is generated JavaScript. It is committed like `schema.d.ts` and never edited by hand. `npm run dev:mock` runs `vite --mode mock`, which sets `VITE_API_MOCK` to `"true"` through `define` and turns the `/api` proxy off.
- **Why:** Brief 8.1 step 1. CC-030 deferred the install to this phase.
- **Alternatives:** A committed `.env.mock` file (rejected: the project never commits `.env` files). Setting the variable in the shell (works, but the syntax differs between PowerShell and Bash).
- **Affects:** `frontend/package.json`, `frontend/public/mockServiceWorker.js`, `frontend/vite.config.ts`, `frontend/src/main.tsx`
- **Needs review:** No

### CC-042 · Decision · Phase C · 2026-09-27
- **What:** How each mock scenario applies. `slow` delays every request by 4s, `timeout` never answers, and `network-error` fails at the network level. `db-unavailable` returns 503 `DB_UNAVAILABLE` on the four writes (A1, T1, T2, N3). `upstream-unavailable` returns 503 `UPSTREAM_UNAVAILABLE` on T1 only, since T2 never calls the Account Service (CC-026). `replica-lag` pauses the mock replica, so after a write every Q read returns the data from before it, with the older `updated_at`. Leaving `replica-lag` lets the replica catch up. `run-active` makes L1 return `running`. L1 is exempt from `slow`, `timeout` and `network-error`, so the run lock follows only `run-active`. The switch takes effect on the next request, with no reload.
- **Why:** SCREENS.md 2.3 names the scenarios but not which endpoints each one touches. A failing L1 already reads as idle (SCREENS.md 1.6), so exempting it changes nothing except that the read freeze does not wait 5s for L1 under `timeout`.
- **Alternatives:** Apply every scenario to every endpoint, L1 included (rejected: `timeout` would hold the whole app frozen until each L1 poll timed out).
- **Affects:** `frontend/src/mocks/handlers.ts`, `frontend/src/mocks/scenarios.ts`
- **Needs review:** No

### CC-043 · Decision · Phase C · 2026-09-27
- **What:** App structure for the screens. (1) The app name in the header is "Wallet". (2) One layout route renders the shell. A pathless child route holds every page and carries the route error boundary, so an error in a page keeps the header and navigation. The shell route has its own boundary for errors in the shell itself. (3) SCREENS.md 4.9 (not found, error boundary) is built with the shell in this task, because every route needs it from the start. Step 8 covers routes 4.1 to 4.8 as `phase-c/8a` to `phase-c/8h`, one commit per route. (4) Connection-lost tracking (SCREENS.md 3) watches reads through the query cache, and L1 is excluded, since a failing L1 means "no run" rather than "wallet unreachable" (SCREENS.md 1.6). A 404 neither sets nor clears the banner. (5) A saved active account is checked with A2 on the primary. Only a 404 clears it and sends the user to `/accounts/new` with the note, so a replica that lags behind a new account cannot log the user out.
- **Why:** SCREENS.md 3 and 4.9 say what the shell shows but not how routes nest. SCREENS.md 1.8 does not say which endpoint confirms that the saved account still exists.
- **Alternatives:** Check the saved account with Q2 (rejected: a new account can be missing from a lagging replica).
- **Affects:** `frontend/src/routes.tsx`, `frontend/src/app/*`
- **Needs review:** No

### CC-044 · Decision · Phase C · 2026-09-27
- **What:** The read freeze (SCREENS.md 1.6) is enforced in one place, `useWalletQuery`, which disables every read and poll while frozen. A guard test fails if any other file calls `useQuery`, except the L1 poll itself. "Frozen" also covers the moment before L1 first answers, so the app never fires a burst of reads into a run that has already started. When L1 turns idle, the reads on screen become enabled again, and each one fetches once because its data is stale. Controls that trigger a request (Review, Send, Top up, Open account, Check status, Find by ID, search, Mark all as read, Export) are disabled with the reason "Paused while an experiment run is in progress." The query client also sets `refetchOnReconnect: false`, so a browser "online" event cannot fire reads during a run (CC-040).
- **Why:** SCREENS.md 1.6 allows no request except L1 while `running`. A per-screen check could be forgotten on one screen. A central gate plus a guard test cannot.
- **Alternatives:** Pause the whole QueryClient (rejected: TanStack Query has no global pause that also blocks `fetchQuery`, and user-triggered requests still need disabled controls).
- **Affects:** `frontend/src/app/useWalletQuery.ts`, `frontend/src/app/runStatus.tsx`, `frontend/src/lib/queryClient.ts`
- **Needs review:** No

### CC-045 · Deviation candidate · Phase C · 2026-09-27
- **What:** On T1, T2 and A1, a 200 or 201 counts as `sent` only when the returned `id` equals the ID the UI sent. Any other success body is `unknown` with the new error kind `id_mismatch`, and "Check status" resolves it through T3. The same rule applies to the T3 check: a 200 is `sent` only for the ID asked about.
- **Why:** CC-040 item (1), approved at Checkpoint B. It is on the write path, so rule 8 of the brief requires this entry. It changes only how the UI classifies a response. What is sent, when, and how often are unchanged: no extra request, no retry and no timeout change.
- **Alternatives:** Keep "any JSON object is sent" (rejected at Checkpoint B).
- **Affects:** `frontend/src/lib/api.ts` (`classify`, `classifyCheck`, `runRequest`, `runCheck`)
- **Needs review:** Yes

### CC-046 · Decision · Phase C · 2026-09-27
- **What:** Outcome details SCREENS.md 2 leaves open. (1) Once a check returns "Not sent", the transfer ID is carried: every later attempt from the same form reuses it, even after "Edit details", until the attempt is sent or fails with 409. A late commit of the first attempt then meets the idempotency rule instead of paying twice. (2) A "Not sent" attempt stays in the session list with that status, so a reload still shows what happened. It leaves the list only when an attempt with that ID is sent. (3) Top-ups use the same copy with their own nouns: "Top-up failed. No money moved.", and 409 reads "This top-up ID was already used for a different top-up. Start a new top-up." (4) The default unknown text is cause-neutral (CC-040 item 4): "The service didn't confirm this request, so money may or may not have moved. Check status before sending again." (5) A second click on Send while a request is in flight sends nothing: the request already carries the same ID.
- **Why:** SCREENS.md 2.1 point 3 requires that "a late commit of the first attempt cannot cause a double payment", which only holds if an edited resend keeps the ID. The other points fill copy and list gaps.
- **Alternatives:** A fresh ID after "Edit details" (rejected: a late first commit plus the edited resend would pay twice).
- **Affects:** `frontend/src/outcome/*`, `frontend/src/components/failover/UnknownOutcome.tsx`
- **Needs review:** No

### CC-047 · Decision · Phase C · 2026-09-27
- **What:** Brief step 8 is committed one route at a time, `phase-c/8a` (Home) to `phase-c/8h` (Status), in the SCREENS.md order. Route 4.9 was built with the shell (CC-043). On Home, while frozen, "Send money" and "Top up" become disabled buttons with one shared reason line; otherwise they are links styled as buttons. The month list is the current month and the 5 before it, counted in `Asia/Kuala_Lumpur` like Q5 (G5). Links to a receipt carry `{ knownSent: true }`, so the receipt can tell "not caught up yet" from "no such transaction" (SCREENS.md 4.5).
- **Why:** One commit per route keeps each reviewable, as CC-034 did for components. SCREENS.md 4.1 does not say how disabled actions look, or which time zone the month list uses.
- **Alternatives:** One commit for all routes (rejected: too large to review).
- **Affects:** `frontend/src/pages/*`, `frontend/src/lib/months.ts`, `frontend/src/app/receiptState.ts`
- **Needs review:** No

### CC-048 · Decision · Phase C · 2026-09-27
- **What:** Open account sends A1 with a client-generated `id` (G4). The ID is kept while the owner name stays the same, so pressing "Open account" again after "Status unknown" repeats the same request, and the idempotency rule stops a second account. A changed name gets a new ID. A success needs the returned `id` to match (CC-045). The unknown state reads "Status unknown" with "Check the account list before opening another." (SCREENS.md 4.7), plus the account ID.
- **Why:** SCREENS.md 4.7 and G4 add the client ID but do not say when a new one is made.
- **Alternatives:** A new ID on every press (rejected: a timeout followed by a second press could open two accounts, which is exactly what G4 prevents).
- **Affects:** `frontend/src/pages/OpenAccountPage.tsx`
- **Needs review:** No

### CC-049 · Deviation candidate · Phase C · 2026-09-27
- **What:** A "Not sent" entry in the "This session" list now has "Send again" (or "Top up again"). It opens `/send` or `/topup` prefilled from the stored attempt and carries that attempt's ID, so the resend reuses it. Before this, the ID was carried only inside the form that got the "Not sent" answer (CC-046), so resolving an attempt from `/activity`, reloading or switching accounts and then sending again used a fresh ID. The form only accepts a matching `not_sent` attempt of the same kind for the active account; anything else starts a fresh form with a console warning.
- **Why:** Found by the final Phase C review. SCREENS.md 2.1.3 requires that a late commit of the first attempt cannot cause a double payment, which fails when the resend gets a new ID.
- **Alternatives:** Seed the carried ID automatically when a new transfer matches a Not sent attempt (rejected: a deliberate second payment of the same amount to the same person would be swallowed by the idempotency rule). Only change the list copy (rejected: leaves the double-payment path open).
- **Affects:** `frontend/src/app/resend.ts`, `frontend/src/app/SessionAttempts.tsx`, `frontend/src/outcome/machine.ts`, `frontend/src/outcome/useMoneyRequest.ts`, `frontend/src/pages/SendPage.tsx`, `frontend/src/pages/TopUpPage.tsx`. It is on the write path: it changes which ID a resend carries, not when or how often a request is sent.
- **Needs review:** Yes

### CC-050 · Decision · Phase C · 2026-09-28
- **What:** Review ruling on CC-045: approved. It is not a methodology deviation, since the wallet is never part of a measured run and what is sent does not change. Two additions from the review. (a) The returned `id` and the sent ID are compared without case on T1, T2, A1 and the T3 check, so a server that returns uppercase UUIDs cannot turn every success into `unknown`. (b) When the error kind is `id_mismatch`, the debug record keeps the returned ID (`returnedId`, `null` when the body has none), and the debug block shows "Sent ID" and "Returned ID" rows.
- **Why:** Review of Checkpoint C, points 1a and 1b. The spec text for this rule is raised as CC-056.
- **Alternatives:** Compare exactly (rejected at review: fragile against a server that changes case).
- **Affects:** `frontend/src/lib/api.ts` (`classify`, `classifyCheck`, `RequestDebug`), `frontend/src/components/failover/DebugDetails.tsx`
- **Needs review:** No

### CC-051 · Decision · Phase C · 2026-09-28
- **What:** Review ruling on CC-049: approved, for the reason given there (a resend from the session list must carry the Not sent attempt's ID). Not a methodology deviation.
- **Why:** Review of Checkpoint C, point 2.
- **Alternatives:** None considered at review.
- **Affects:** Nothing new. CC-049 stands as built.
- **Needs review:** No

### CC-052 · Decision · Phase C · 2026-09-28
- **What:** A 409 `IDEMPOTENCY_CONFLICT` on a carried ID now reads "An earlier attempt with this ID went through after all, so this one was not sent. Check status to see what was paid." under the title "Not sent", and offers "Check status" (T3 on that ID) instead of "Start a new transfer". Top-ups read "An earlier attempt with this ID went through after all, so this top-up was not added. Check status to see what was added." A 409 on an ID that was never carried keeps the old copy. "Carried" means the attempt reused the ID of a Not sent attempt (CC-046, CC-049). The session list stores such an attempt as `unknown` with the new copy, so it offers Check status there too, and a check that finds the transaction removes it. Supersedes the 409 part of CC-046 point 3 for carried IDs.
- **Why:** Review of Checkpoint C, point 3. After CC-046 and CC-049, a 409 on a resend most likely means the first attempt committed late with its original details. "Start a new transfer" invited a second payment. It touches the write path only in what the UI shows after a 409 and in one user-triggered T3; what is sent is unchanged.
- **Alternatives:** Keep the session entry as `failed` (rejected: the list would say "Check status" with no button).
- **Affects:** `frontend/src/outcome/messages.ts` (`failureFor`, `Failure.checkable`), `machine.ts` (`check` from a checkable failure), `useMoneyRequest.ts`, `OutcomePanel.tsx`. The spec text is raised as CC-057.
- **Needs review:** No

### CC-053 · Decision · Phase C · 2026-09-28
- **What:** Open account now follows the transfer rule for its client ID. After "Status unknown", the account ID is carried through name edits until an attempt is opened or gets a 409; after that the next attempt gets a fresh ID. Without an unknown attempt, each press gets a fresh ID, even for the same name. A form opened after an account was created starts with a fresh ID. Supersedes the "same name keeps the same ID" rule of CC-048.
- **Why:** Review of Checkpoint C, point 4. Under CC-048 a name edit after a timeout made a new ID, so a late first commit plus the renamed resend could open two accounts. It changes which ID A1 carries, not when or how often A1 is sent.
- **Alternatives:** Keep CC-048 (rejected at review).
- **Affects:** `frontend/src/pages/OpenAccountPage.tsx`
- **Needs review:** No

### CC-054 · Decision · Phase C · 2026-09-28
- **What:** Two freeze leaks outside `useQuery` are closed, and a guard covers the rest. (a) On `/send`, "Paste an account ID" is disabled while frozen, shows the pause reason as its helper, and a blur does no A2 lookup. (b) The Q6 export was already a disabled button with the pause reason while frozen; a test now opens the dialog, starts a run and checks that the link is replaced. (c) `guards.test.ts` fails on any direct request (a client method, raw `fetch`, `fetchQuery`, `runRead`, `runRequest`, `runCheck`, or a read helper given the client) outside a reviewed list of modules. A second test fails if a module on that list does not use `useFrozen`, `useFreezeReason` or `useWalletQuery`. `lib/api.ts`, `app/queries.ts` and the L1 poll in `app/runStatus.tsx` only define requests or are the freeze itself, and are exempt.
- **Why:** Review of Checkpoint C, point 5. CC-044's guard only covered `useQuery`.
- **Alternatives:** Wrap the client so it refuses requests while frozen (rejected: the client does not know the run status, and a write already in flight must still finish, SCREENS.md 1.6.4).
- **Affects:** `frontend/src/app/RecipientField.tsx`, `frontend/src/test/guards.test.ts`, `frontend/src/pages/ActivityPage.test.tsx`
- **Needs review:** No

### CC-055 · Decision · Phase C · 2026-09-28
- **What:** The `db-unavailable` scenario now also returns 503 `DB_UNAVAILABLE` on A2 and T3, since both read the primary. The mock now shows that a 503 on the saved-account check keeps the account (CC-043 point 5), and that "Check status" stays unknown with "Still can't reach the service. Check again in a moment." while the primary is down (SCREENS.md 2.1 point 4). On Home the connection-lost banner now appears in this scenario, because A2 is a read that fails. "L1 fails, so the UI treats the generator as idle" is covered by `runStatus.test.tsx`, "a failing L1 counts as idle (SCREENS.md 1.6)", with a 500 on L1. No scenario exercises it. Extends CC-042.
- **Why:** Review of Checkpoint C, point 6.
- **Alternatives:** A separate scenario for primary reads (rejected: `db-unavailable` means the primary is down, which covers both).
- **Affects:** `frontend/src/mocks/handlers.ts`, `frontend/src/mocks/scenarios.ts`
- **Needs review:** No

### CC-056 · Spec change request · Phase C · 2026-09-28
- **What:** Bring SCREENS.md in line with CC-045 and CC-050. (1) Section 2.2, row 1: "What came back" becomes "201, or 200 for an idempotent repeat, with the same `id` that was sent". (2) Section 2.3, debug block item 3 becomes "Error kind: timeout, network, envelope code, unparseable body, or id mismatch. For an id mismatch the block also shows the sent ID and the returned ID." (3) Optionally, a sentence under 2.2: "IDs are compared without regard to case."
- **Why:** Review of Checkpoint C, point 1. The code already follows this rule; the spec still counts any 200 or 201 as sent.
- **Alternatives:** Leave the rule documented only in the notes (rejected at review).
- **Affects:** `frontend/SCREENS.md` 2.2 and 2.3. No code change once approved.
- **Needs review:** Yes

### CC-057 · Spec change request · Phase C · 2026-09-28
- **What:** Split the 409 row in SCREENS.md 2.2 into two rows. (1) "409 `IDEMPOTENCY_CONFLICT` on an ID that was never carried": `failed`, danger alert, "This transfer ID was already used for a different payment. Start a new transfer." (2) "409 `IDEMPOTENCY_CONFLICT` on a carried ID (after Not sent)": `failed`, warning alert titled "Not sent", "An earlier attempt with this ID went through after all, so this one was not sent. Check status to see what was paid.", with "Check status" (T3 on that ID). Top-ups use the same rows with their own nouns ("Start a new top-up"; "so this top-up was not added. Check status to see what was added.").
- **Why:** Review of Checkpoint C, point 3, built as CC-052.
- **Alternatives:** None considered at review.
- **Affects:** `frontend/SCREENS.md` 2.2. No code change once approved.
- **Needs review:** Yes

### CC-058 · Spec change request · Phase C · 2026-09-28
- **What:** In the SCREENS.md 2.3 scenario table, the `db-unavailable` row becomes "Writes, A2 and T3 return 503 `DB_UNAVAILABLE`".
- **Why:** CC-055 extends the scenario to the two primary reads, as the review asked, so the table no longer matches the mock. Raised so the spec and the code agree.
- **Alternatives:** Leave the table as is and rely on CC-055 (rejected: the table is what a reader of the spec checks the mock against).
- **Affects:** `frontend/SCREENS.md` 2.3. No code change once approved.
- **Needs review:** Yes

## Checkpoint C report · 2026-09-28
1. **Built:**
   - **Routes:** all nine SCREENS.md routes run against MSW mocks: Home, Send, Top up, Activity, Receipt, Notifications, Open account, Status, and Not found with the route error boundary. The shell has the header, navigation, account switcher with Find by ID, notification bell, theme toggle, run-lock banner and connection-lost banner.
   - **Mock layer:** a mock database with a primary and a replica copy, and the eight SCREENS.md 2.3 scenarios behind a dev toolbar (CC-041, CC-042, CC-055).
   - **Read freeze:** while L1 reports a run, or before L1 first answers, nothing but L1 is requested. Reads are gated in `useWalletQuery`. Every other request lives in a reviewed module that checks the freeze, and guard tests enforce both (CC-044, CC-054).
   - **Outcome model:** one state machine for `/send` and `/topup` covers sent, rejected, failed, unknown, checking and not sent. It carries the ID after Not sent (CC-046). Send again from the session list reuses that ID (CC-049). A 409 on a carried ID offers Check status (CC-052). A success counts only when the returned ID matches, ignoring case (CC-045, CC-050).
   - **Balances:** read-your-writes by `updated_at`. A malformed balance is never stored.
   - **Reviews:** a fresh final review found 0 critical and 3 important issues, all fixed test-first. Your review of the first report gave seven points, all applied test-first (CC-050 to CC-055).
2. **Acceptance:**
   - `npm run build`: pass.
   - `npm run typecheck`: pass.
   - `npm test`: 48 files, 512 tests, all pass.
   - Phase B searches: `guards.test.ts` runs them on every test run (raw hex, `dark:`, `type="number"`, `parseFloat(`, `Number(`, colliding size utilities, exact pins), plus the `useQuery` guard, the MSW import guard and the direct-request guard. All pass. A scan for unary `+` finds nothing.
   - Bundle: neither MSW nor the `/dev/components` page is in the production bundle. The dev toolbar's code is, but it only renders when `VITE_API_MOCK=true` (deferred minor below).
   - Scenario walkthrough: `npm run dev:mock` in a real browser (Playwright, Chromium), with a fresh mock database and Aisyah active each time. All eight scenarios on Home, Send and Top up. Results are in the table below.
   - Keyboard-only pass through `/send`: pass. Tab order is: recent recipient chips, Choose an account, Paste an account ID, Amount, Reference, Review. Enter on a chip picks it. `12.5` becomes `12.50` on Tab. Enter on Review opens the dialog. Escape closes it and focus returns to Review. Enter reopens it, and Enter on "Send RM 12.50" shows Transfer sent. Two minor focus findings are listed below.
   - Themes: full-page screenshots of all nine routes in light and dark, at 1280px wide, in `.playwright-mcp/checkpoint-c/` (untracked). All look correct. None of the nine routes scrolls sideways at 1280px or 375px.

   What each scenario shows (CC_KICKOFF.md 8.2):

   | Scenario | Home | `/send` (RM 250.00 to Daniel Tan) | `/topup` (RM 500.00) |
   |---|---|---|---|
   | `normal` | Name, balance RM 1,250.00, this month's totals, recent activity | "Transfer sent", "RM 250.00 to Daniel Tan.", "New balance RM 1,000.00", View receipt, Send another | "Top-up added", "RM 500.00 added.", "New balance RM 1,750.00", View receipt |
   | `slow` | Skeletons for about 4s, then the same as normal | "Sending RM 250.00" with a spinner, then sent after 4.4s | "Adding RM 500.00", then added after 4.4s |
   | `timeout` | After 5s: "Balance unavailable", "Can't load this month's totals.", "Can't load recent activity.", and the connection-lost banner | After 5.4s: "Status unknown", the neutral unknown text, the transaction ID, Check status. Checking after switching back to normal shows "Not sent" with Send again and Edit details | Same as Send, with "Top up again" |
   | `db-unavailable` | Balance, totals and activity load from the replica. The connection-lost banner shows and the owner name is missing, because the saved-account check (A2) now fails with 503 while the account is kept (CC-055) | "Transfer failed", "No money moved.", the transaction ID, Start a new transfer | "Top-up failed", "No money moved.", Start a new top-up |
   | `upstream-unavailable` | Same as normal | "Transfer failed", "No money moved. The account check couldn't run." | "Top-up added": T2 never calls the Account Service (CC-026) |
   | `network-error` | At once: "Balance unavailable", both "Can't load" messages, the connection-lost banner | "Status unknown" with Check status; after a check under normal, "Not sent" with Send again | Same, with "Top up again" |
   | `replica-lag` | Same as normal (no write yet) | "New balance RM 1,000.00". After Send another, the form shows "Balance RM 1,000.00" although the replica still says 1,250.00 | "New balance RM 1,750.00", then "Balance RM 1,750.00" |
   | `run-active` | Run-lock banner with the end time. Balance, totals and activity read "Paused during experiment run". Send money and Top up are disabled with "Paused while an experiment run is in progress." | Run-lock banner, Review disabled with the reason, and over 6s the only request is `GET /api/loadgen/status` | Same as Send |

   Unit tests cover the cases the toolbar cannot show: a committed write whose response is lost, a 409 on a carried ID, Check status under `db-unavailable`, and a failing L1 read as idle.
3. **Needs review:**
   - No open deviation candidates. You approved CC-045 and CC-049 (CC-050, CC-051). CC-052 and CC-053 touch the write path in the same way CC-049 does: they change what the UI shows after a 409 and which ID a resend carries, not when or how often a request is sent. You directed both, so they are logged as decisions.
   - Spec change requests: CC-056 (a success needs the same ID; `id_mismatch` in the debug block), CC-057 (the 409 on a carried ID), CC-058 (the `db-unavailable` row).
4. **Open questions:**
   - Open account has the same 409 problem as point 3 of your review. After CC-053, a 409 on a carried account ID most likely means the first attempt opened the account under the original name. The copy still says "This account ID was already used. Open the account again.", which invites a second account. Should it get the CC-052 treatment? It would need a check through A2, since A1 has no T3.
   - Nothing else blocks the next phase.
5. **Differs from the brief:**
   - Step 8 went in as one commit per route, `phase-c/8a` to `phase-c/8h` (CC-047). Route 4.9 was built with the shell (CC-043).
   - Review fixes are in extra `phase-c/review` and `phase-c/review-2` commits. The second pass is one commit for seven points, because one test file holds tests for several points.
   - L1 is exempt from `slow`, `timeout` and `network-error` (CC-042), and `db-unavailable` also covers A2 and T3 (CC-055, CC-058).
   - Test-level rulings: a test-only popover stand-in in `setup.ts`, because jsdom cannot open popovers. The shell tests were written before the shell. Two test typos in the plan were fixed. The session-list test waits for L1's first answer. A flaky polling test now waits for the page to unmount.
6. **Next phase needs:** approval of this checkpoint and decisions on CC-056, CC-057 and CC-058, plus an answer on the Open account 409 question. The real services and the local Patroni stack get their own brief (CC_KICKOFF.md 8.2).

**Deferred minor findings:**
- From the final review:
  - The in-flight write test does not assert that the controls stay disabled after the run lock starts.
  - On page 2 or later of Notifications, "Mark all as read" covers only that page.
  - Pagination on Activity and Notifications is not disabled during a run.
  - A receipt that finds nothing for an unknown session attempt does not mark it "Not sent".
  - If `sessionStorage` throws, the session list warns on every render.
  - A slow A2 lookup for a pasted ID can overwrite a recipient chosen after it started.
  - "Not sent" entries cannot be dismissed.
  - A stored balance with a malformed time never updates (mostly closed by the malformed-balance fix).
- From the walkthrough:
  - The review dialog opens with focus on "Copy Account ID", not on the Send button.
  - After an outcome replaces the form, focus falls back to the page body. The alert is still announced.
  - At 375px the Activity table scrolls inside its container, so Type and Amount start off-screen.
  - Seeded mock accounts carry the seed time as `updated_at`, older than their seeded history, so Home reads "As of 30 Jul 2026".
  - While Check status runs after a carried 409, the panel briefly shows "Status unknown".
  - The dev toolbar's code is in the production bundle. It never renders there, because `flags.mock` is read at runtime rather than removed at build time.

### CC-059 · Decision · Phase C · 2026-09-28
- **What:** CC-056 approved at review, including the optional sentence "IDs are compared without regard to case." Applied to SCREENS.md: row 1 of 2.2, the new sentence under 2.2, and debug block item 3 in 2.3.
- **Why:** Review of Checkpoint C, second round, point 1.
- **Alternatives:** None.
- **Affects:** `frontend/SCREENS.md` 2.2 and 2.3. No code change: CC-045 and CC-050 already do this.
- **Needs review:** No

### CC-060 · Decision · Phase C · 2026-09-28
- **What:** CC-058 approved at review and applied: the `db-unavailable` row in SCREENS.md 2.3 now reads "Writes, A2 and T3 return 503 `DB_UNAVAILABLE`".
- **Why:** Review of Checkpoint C, second round, point 2.
- **Alternatives:** None.
- **Affects:** `frontend/SCREENS.md` 2.3
- **Needs review:** No

### CC-061 · Decision · Phase C · 2026-09-28
- **What:** CC-057 approved with one change, and CC-052 changed to match. A 409 `IDEMPOTENCY_CONFLICT` on a carried ID is now `unknown`, not `failed`, because money probably moved and `failed` means "no money moved" (SCREENS.md 2.1). It shows the CC-052 copy under the title "Not sent", and Check status uses the normal unknown -> checking path. The checkable-failure transition from CC-052 is removed, along with `Failure.checkable`. The unknown and checking states carry their own title and message, so the panel keeps "Not sent" while T3 runs: the "Status unknown" flash listed as a deferred minor is gone. A check that fails keeps the title and shows "Still can't reach the service. Check again in a moment." The ID stays carried. When the check returns `sent`, the sent view shows the amount and recipient from the T3 response, never from the form, since the form may hold edited details. Tests pin this for both transfers and top-ups. The page now agrees with the session list, which already stored the attempt as `unknown`. Applied to SCREENS.md: 2.1 item 6, the two 409 rows in 2.2 (the carried one with state `unknown`) plus the top-up nouns, and 2.4 item 5 (`not_sent` attempts stay in the list).
- **Why:** Review of Checkpoint C, second round, point 3. Supersedes the state and transition parts of CC-052; its copy stands.
- **Alternatives:** Keep a checkable `failed` state (rejected at review: `failed` promises no money moved).
- **Affects:** `frontend/src/outcome/machine.ts`, `messages.ts`, `useMoneyRequest.ts`, `OutcomePanel.tsx`, `frontend/src/components/failover/UnknownOutcome.tsx` (optional `title`), `frontend/SCREENS.md` 2.1, 2.2 and 2.4
- **Needs review:** No

### CC-062 · Decision · Phase C · 2026-09-28
- **What:** Open account gets the same treatment as transfers.
  - "Status unknown" now offers Check status, which calls A2 on the primary with the carried ID. The button follows the read freeze.
  - A2 200 for that ID shows "Account opened" for that account and ends the carry.
  - A2 404 shows "Not opened" ("The service has no record of this account, so it was not opened. You can open it again.") and keeps the ID carried, so the next "Open account" reuses it.
  - Any other failure stays unknown with "Still can't reach the service. Check again in a moment." A 200 for a different ID also stays unknown (CC-045).
  - A 409 on a carried account ID is unknown, not failed. It is titled "Not opened", reads "An earlier attempt with this ID opened the account after all, so this one was not opened. Check status to see the account.", and offers the same Check status.
  - A 409 on an ID that was never carried keeps "Account not opened", and the next attempt gets a fresh ID (CC-053).
- **Why:** Review of Checkpoint C, second round, point 4, which answers the open question in the report. The SCREENS.md 4.7 wording is raised as CC-063.
- **Alternatives:** Check through Q1, the account list (rejected: a lagging replica would report "not opened" for an account that exists).
- **Affects:** `frontend/src/pages/OpenAccountPage.tsx`
- **Needs review:** No

### CC-063 · Spec change request · Phase C · 2026-09-28
- **What:** Update SCREENS.md 4.7 to match CC-062. **Data:** "A1, and A2 on the primary for Check status." Replace **Timeout** with **Unknown outcome:** "A timeout, a dropped connection or an unreadable response shows 'Status unknown. Check the account list before opening another.' with 'Check status'. A 409 on a carried ID shows 'Not opened. An earlier attempt with this ID opened the account after all, so this one was not opened. Check status to see the account.' with 'Check status'. Check status calls A2 on the primary with the same ID: 200 shows 'Account opened' for that account; 404 shows 'Not opened. The service has no record of this account, so it was not opened. You can open it again.' and the next attempt reuses the ID; anything else stays unknown with 'Still can't reach the service. Check again in a moment.' Check status is disabled during a run. After 'Status unknown' the ID is kept through name edits until an attempt opens the account or gets a 409 on an ID that was never carried."
- **Why:** Review of Checkpoint C, second round, point 4. 4.7 describes only the timeout case and has no Check status.
- **Alternatives:** None.
- **Affects:** `frontend/SCREENS.md` 4.7. No code change once approved.
- **Needs review:** Yes

### CC-064 · Decision · Phase C · 2026-09-28
- **What:** A pasted-ID lookup on `/send` (A2 on blur) can no longer overwrite a newer choice. Each lookup takes a sequence number, and each chip or picker choice bumps a counter. A result that is not from the latest lookup is ignored. A result that arrives after a chip or picker choice updates the pasted field's note but never replaces the recipient. Tested under the `slow` scenario, and with an older lookup that answers last.
- **Why:** Review of Checkpoint C, second round, point 5a. A deferred minor from the final review.
- **Alternatives:** Abort the older request (rejected: `fetchQuery` shares the cached A2 query with Find by ID, and cancelling it would affect that caller).
- **Affects:** `frontend/src/app/RecipientField.tsx`
- **Needs review:** No

### CC-065 · Decision · Phase C · 2026-09-28
- **What:** When a receipt for an unknown session attempt gets 404 from T3, the attempt is marked Not sent with the same message Check status uses, so its "Send again" carries the ID (CC-049). A T3 failure other than 404 leaves it unknown.
- **Why:** Review of Checkpoint C, second round, point 5b. A deferred minor from the final review.
- **Alternatives:** None.
- **Affects:** `frontend/src/pages/ReceiptPage.tsx`
- **Needs review:** No

### CC-066 · Decision · Phase C · 2026-09-28
- **What:** Previous and Next on Activity and Notifications are disabled while frozen, with one "Paused while an experiment run is in progress." line under them. The page on screen stays visible instead of turning into a skeleton for a page that cannot load (SCREENS.md 1.6.3). `Pagination` gains an optional `disabledReason`.
- **Why:** Review of Checkpoint C, second round, point 5c. A deferred minor from the final review.
- **Alternatives:** None.
- **Affects:** `frontend/src/components/layout/Pagination.tsx`, `frontend/src/pages/ActivityPage.tsx`, `frontend/src/pages/NotificationsPage.tsx`
- **Needs review:** No

### CC-067 · Decision · Phase C · 2026-09-28
- **What:** When an outcome replaces the form, focus moves to the outcome heading. This covers every outcome on `/send` and `/topup`, and "Account opened" on `/accounts/new`. While Check status runs, focus stays on the button, and the new heading takes focus when the answer arrives. The `InlineAlert` title takes `tabIndex={-1}`, so script can focus it but Tab skips it, and it shows no focus ring.
- **Why:** Review of Checkpoint C, second round, point 5d. Found in the Task 10 walkthrough: focus fell back to the page body.
- **Alternatives:** Make the alert title an `h2` (rejected for now: it would change the heading outline of every page with an alert).
- **Affects:** `frontend/src/components/feedback/InlineAlert.tsx` (`focusAlertTitle`), `frontend/src/outcome/OutcomePanel.tsx`, `frontend/src/pages/OpenAccountPage.tsx`
- **Needs review:** No

### CC-068 · Known issue · Phase C · 2026-09-28
- **What:** The review dialog still opens with focus on its first focusable element ("Copy Account ID"). It stays deferred. When it is fixed, the initial focus goes to the dialog heading, never to the Send button, so a money action is never one Enter away.
- **Why:** Review of Checkpoint C, second round, point 6.
- **Alternatives:** Focus the Send button (rejected at review).
- **Affects:** `frontend/src/components/disclosure/Dialog.tsx`, when fixed
- **Needs review:** No

### CC-069 · Known issue · Phase C · 2026-09-28
- **What:** The mock seed gives each account the seed time as `updated_at`, which is older than its seeded history, so Home reads "As of 30 Jul 2026". It stays as is in the mock. Carried into the services brief: the real seed must set each account's `updated_at` no earlier than its latest seeded transaction.
- **Why:** Review of Checkpoint C, second round, point 7. The other deferred minors stay in the notes as they are.
- **Alternatives:** None.
- **Affects:** `frontend/src/mocks/db.ts` (unchanged), and the services brief
- **Needs review:** No

### Checkpoint C addendum · 2026-09-28
Review decisions applied:
- CC-056 and CC-058 approved and applied to SCREENS.md (CC-059, CC-060).
- CC-057 approved with a change: a 409 on a carried ID is `unknown` titled "Not sent", and the checkable failure is gone. Applied to the code and to SCREENS.md 2.1, 2.2 and 2.4 (CC-061).
- Open account gets Check status through A2 on the primary (CC-062). Its SCREENS.md 4.7 wording is raised as CC-063.
- Four deferred minors pulled into Phase C: stale pasted-ID lookups (CC-064), receipt 404 marks the attempt Not sent (CC-065), pagination disabled while frozen (CC-066), and focus on the outcome heading (CC-067).
- The review dialog focus stays deferred, with the rule to focus its heading when fixed (CC-068). The seed rule for `updated_at` goes into the services brief (CC-069). The other deferred minors stay as listed in the report. The "Status unknown" flash after a carried 409 is gone (CC-061).

Acceptance rerun: `npm test` 526 passed (48 files), `npm run typecheck` clean, `npm run build` succeeds, and MSW is not in the production bundle. Each new test failed before its change. The fix that reads the top-up amount from T3 was also checked with a mutation that takes the amount from the form: the test failed, then passed once the mutation was reverted. Tagged `checkpoint-c` on main.

### CC-070 · Decision · Phase C · 2026-09-28
- **What:** CC-063 approved with three edits and applied to SCREENS.md 4.7. (1) The unknown outcome's first line is now "Status unknown. Check status before opening another account.", since the Check status button now answers the question. The page copy changed to match, test-first. (2) The last sentence is now "After 'Status unknown', the ID is kept through name edits until the account is confirmed opened, by A1 or by Check status." The code already did this: during a carry a 409 keeps the ID, and only A1 success or a Check status 200 ends it. (3) New: "'Account opened' after Check status shows the owner name from the A2 response, never from the form." The code already did this. A new test edits the name in the form before Check status and expects the name from A2. A mutation that takes the name from the form fails it, and the test passes again once the mutation is reverted.
- **Why:** Review of CC-063. The account version of the CC-061 rule for T3.
- **Alternatives:** None.
- **Affects:** `frontend/SCREENS.md` 4.7, `frontend/src/pages/OpenAccountPage.tsx` (copy), `frontend/src/pages/OpenAccountPage.test.tsx`
- **Needs review:** No

Phase C closed on 2026-09-28. The services work waits for its own brief.
