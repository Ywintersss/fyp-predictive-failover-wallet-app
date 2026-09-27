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
