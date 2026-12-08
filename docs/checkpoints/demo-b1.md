# Demo console package B1: freeze change, demo-run banner, Vercel config, stop report

Written 9 Dec 2026. Plan: `docs/plans/FYP_Part2_Demo_Console_Phase_Plan.md` v1.4 on `main` (`ff1dce3`), Sections 11.2 and 11.3. Brief: B1 v1.0, with the user's rulings of 8 Dec on C1 to C6 and on the guard question. Notes: `docs/dev-notes/demo-b1.md` (CC-140 to CC-148).

## 1. State

```
$ git worktree list            (start)
D:/Projects/FYP/fyp-predictive-failover-wallet-app  587fb18 [main]
D:/Projects/FYP/wallet-app-spec                     587fb18 [demo/spec]

$ git worktree list            (end)
D:/Projects/FYP/fyp-predictive-failover-wallet-app  2fe4709 [main]
D:/Projects/FYP/wallet-app-b1                       3e5c43d [demo/b1]
D:/Projects/FYP/wallet-app-b2                       f8fc192 [demo/b2]
D:/Projects/FYP/wallet-app-b3                       a052b2f [demo/b3]
D:/Projects/FYP/wallet-app-spec                     587fb18 [demo/spec]

$ git log --oneline ff1dce3..demo/b1
3e5c43d demo-b1/8: dev notes CC-140 to CC-148
d161ec6 demo-b1/7: DevToolbar test counts nine scenarios (CC-146)
6ec9b8d demo-b1/6: guard exemption for X1 and X2 only, shell-side runtime test (CC-145)
f9ea7c5 demo-b1/5: frontend/vercel.json rewrites, demo before api (CC-144)
ee17e77 demo-b1/4: seed accounts 998, 999, 1000 for the demo lane (CC-143)
2dcd0f7 demo-b1/3: demo-run banner and its shell insertion point (CC-142)
89847fc demo-b1/2: mock scenario demo-active, L1 mode "demo" (CC-141)
8365e66 demo-b1/1: freeze only on evaluation runs, demoRunning for mode "demo" (CC-140)
```

- The plan v1.4 precondition was missing at the start (only on disk, uncommitted). At the user's word, Claude Code committed it alone on `main` as `ff1dce3 docs: demo console phase plan v1.4`. The spec change (`4fc37c3`, `587fb18`) was already on `main`.
- `demo/b1` branches from `ff1dce3`. Since then `main` gained B3's nine commits (to `2fe4709`). Not brought in. B3 touches none of B1's files, and none of B3's files names X1, X2 or `demo/client` (checked with `git grep` on `main`).
- Nothing pushed, nothing merged, no tags. No docker, kind, Vercel, AWS or Cloudflare command was run.
- The user's uncommitted `.gitignore` line (`.env.local`) in the main checkout is untouched.

## 2. Item 1: what runStatus.tsx did before the change

(a) Before the first L1 answer since the page loaded: frozen. The query is pending, the value is `known: false` (`runStatus.tsx:42` at `ff1dce3`), and `useFrozen` returns `!known || running` (`:55-58`). `useFreezeReason` gives "Checking for an experiment run."

(b) When the L1 request fails: idle. The value is `known: true, running: false, reachable: false` (`:44`); `/status` shows L1 unreachable.

Both already matched the spec. The only difference was that a success set `running` from `state` alone and ignored `mode`.

## 3. What was built

1. **Freeze** (CC-140). `RunStatus` gains `demoRunning: boolean`. `running` is `state === "running" && mode !== "demo"`; `demoRunning` is `state === "running" && mode === "demo"`. Missing, null, `"evaluation"` and any other value freeze. `useFrozen`, `useFreezeReason` and the eight direct readers are unchanged.
2. **Mock scenario `demo-active`** (CC-141). L1 answers `running` with `mode: "demo"`. `run-active` still sends no `mode`.
3. **Demo-run banner** (CC-142). `DemoRunBanner`, inserted once in `Banners` in `app/Shell.tsx`, between run-lock and connection-lost, hidden on `/demo`.
4. **Seed accounts** (CC-143). `frontend/src/demo/accounts.ts`. IDs match `seed_account_id(n)`.
5. **Vercel** (CC-144). `frontend/vercel.json`, the brief's content, nothing at the root.
6. **Guard** (CC-145). Lines 55, 67 and 85 of `guards.test.ts`, the freeze-gate tolerance, and the new block with checks a to d. A shell-side runtime test in `runStatus.test.tsx`.
7. **Connection-lost.** No change to `app/connection.ts` (ruling C3). `connection.ts:20` already skips any query with `meta: { tracksConnection: false }`.

## 4. Tests and results

Node v24.21.0 through `fnm use 24`. `npm ci` in the worktree (lockfile only).

| Check | Before (`ff1dce3`) | After (`3e5c43d`) |
|---|---|---|
| `npx vitest run` (frontend) | 48 files, 539 passed | 49 files, 568 passed |
| `npx tsc --noEmit` | clean | clean |
| `npm run build` | not run | built |
| Lint | none configured (CC-148) | none configured |
| `uv --directory contract run --frozen pytest -q` | 267 passed (B0's report) | 267 passed |
| `uv --directory services run --frozen pytest -q -m "not db"` | 340 passed, 33 deselected (B0's report) | 340 passed, 33 deselected |

Frontend files changed, with their test counts:

| File | Before | After | Note |
|---|---|---|---|
| `frontend/src/app/runStatus.test.tsx` | 5 | 19 | Owned by ruling C1. The five original tests unchanged |
| `frontend/src/mocks/scenarios.test.ts` | 15 | 16 | Owned by ruling C1. Count test eight to nine, one new test, one new assertion on `run-active` |
| `frontend/src/components/failover/DemoRunBanner.test.tsx` | new | 10 | Owned by ruling C1 |
| `frontend/src/test/guards.test.ts` | 10 | 14 | Owned |
| `frontend/src/dev/DevToolbar.test.tsx` | 2 | 2 | Not owned; count fix only (deviation 1) |

The 14 new tests in `runStatus.test.tsx`:
- L1 table rows: no answer yet; idle; running and demo; running with evaluation, null, missing and `"Demo"`; failed request (8).
- Demo mode lets reads out with no run-lock banner (1).
- Evaluation, missing and `"rehearsal"` freeze as today (3).
- A switch from demo to evaluation freezes at the next answer (1).
- The shell-side X1 and X2 runtime test (1).

The 10 in `DemoRunBanner.test.tsx`:
- Shown, with its link (1).
- Shown on `/activity`, `/status` and `/accounts/new` (3).
- Not on `/demo` (1).
- Not while idle (1).
- Never with run-lock (1).
- Above connection-lost (1).
- C3: a failing query with `tracksConnection: false` does not raise connection-lost (1).
- C3: a failing ordinary query still does (1).

Each production step was RED first (counts in each note). The four guard checks were each shown to fail on a temporary fixture and to ignore type-only imports (CC-145).

## 5. Deviations

1. **`frontend/src/dev/DevToolbar.test.tsx:6,11`** (CC-146). "eight" to "nine" and `toHaveLength(8)` to `9`. The file is outside B1's list. The edit is a direct result of `demo-active`. Revert-safe if ruled otherwise.
2. **Deviation candidates under standing rule 8** (CC-147).
   - The freeze change: evaluation runs and a missing `mode` still freeze.
   - `vercel.json`: Vercel's proxy timeout and retry behaviour on external rewrites were not checked. Check during I1.
3. **No lint** (CC-148). No lint script or config exists; ruling C5.
4. **Guard commit message amended.** The guard step was first committed as `demo-b1/7` after a failed commit for the count fix. It was amended to `demo-b1/6` before anything else was committed. That was a local amend of the last commit, not a rebase.
5. **The banner is not on the dev components page.** `frontend/src/dev/ComponentsPage.tsx` is not B1's file.

## 6. Facts for the next package

1. **Run status.** `import { useRunStatus, useFrozen, useFreezeReason } from "../app/runStatus"` (from `src/demo/`). The status is `RunStatus`:
   - `known: boolean`
   - `running: boolean` (an evaluation run; freezes)
   - `demoRunning: boolean` (a demo run; never freezes)
   - `reachable: boolean | null`
   - `runId: string | null`
   - `endsAt: string | null`
   - `checkedAt: string | null`

   `running` and `demoRunning` are never both true. A component reads them with `const { running, demoRunning } = useRunStatus();`. The run-lock state is `useFrozen()`, which is `!known || running`.
2. **How the guard exempts X1 and X2.** It is a static test, not a runtime filter. A query is frozen only if it goes through `useWalletQuery`, so B2's polls must be plain `useQuery` in `frontend/src/demo/useDemoQuery.ts`, with `meta: { tracksConnection: false }`. Every request-call line there must contain the literal path `"/api/demo/status"` or `"/api/demo/live"`, on the same line as the `.GET(` or `runRead(` call (a call split across lines fails check a).
3. **Final guard entries** in `frontend/src/test/guards.test.ts`:
   - line 55 (CC-044 allow list): `"app/useWalletQuery.ts", "app/runStatus.tsx", "demo/useDemoQuery.ts"`
   - line 67 (`REQUEST_DEFINITIONS`): `"lib/api.ts", "app/queries.ts", "app/runStatus.tsx", "demo/useDemoQuery.ts", "demo/client.ts"`
   - lines 69-86 (`FREEZE_CHECKED`, 16 entries): `app/AccountSwitcher.tsx`, `app/activeAccount.tsx`, `app/balances.tsx`, `app/NotificationBell.tsx`, `app/RecipientField.tsx`, `app/SessionAttempts.tsx`, `outcome/useMoneyRequest.ts`, `pages/ActivityPage.tsx`, `pages/HomePage.tsx`, `pages/NotificationsPage.tsx`, `pages/OpenAccountPage.tsx`, `pages/ReceiptPage.tsx`, `pages/SendPage.tsx`, `pages/StatusPage.tsx`, `pages/TopUpPage.tsx`, `demo/useLane.ts` (line 85)
4. **New test block:** `describe("X1 and X2 are the only demo requests exempt from the read freeze (SCREENS.md 1.5, 1.6)")`, lines 136-161. Checks:
   - a. `useDemoQuery.ts`: every request-call line names `/api/demo/status` or `/api/demo/live`, no other `/api/` or `/ghosts/` path appears in the file, and each of the two appears on at least one request-call line.
   - b. No other app file under `src/` (excluding `*.test.*`, `test/**`, `mocks/**`, `*.d.ts`) contains `/api/demo/status` or `/api/demo/live`.
   - c. Every such file other than `useDemoQuery.ts` with a value import or re-export of `demo/client` calls `useFrozen`, `useFreezeReason` or `useWalletQuery`. `import type` and `import { type X }` don't count.
   - d. Once `pages/DemoPage.tsx` exists, `demo/useDemoQuery.ts`, `demo/client.ts` and `demo/useLane.ts` must all exist. Until then a missing one passes (also in the line 106-109 freeze-gate test), and no other entry gets this tolerance.
5. **Banner:** `DemoRunBanner` in `frontend/src/components/failover/DemoRunBanner.tsx`, no props. It is already rendered by the shell on every route but `/demo`; B2 does not render it.
6. **Accounts:** `frontend/src/demo/accounts.ts` exports `type DemoAccount = { readonly n: 998 | 999 | 1000; readonly label: string; readonly id: string }` and `DEMO_ACCOUNTS: readonly DemoAccount[]` (998, 999, 1000 in order; labels "Account 998", "Account 999", "Account 1000").
7. **Mock:** scenario `demo-active` makes L1 report `running` with `mode: "demo"`, so the demo-run banner shows and nothing freezes. `run-active` has no `mode` and freezes.
8. **Item 1 result:** before the change, no answer yet was frozen and a failed L1 was idle; both already matched SCREENS.md 1.6 (Section 2).
9. **Vercel:** `frontend/vercel.json`. The Vercel project's root directory must be `frontend`, Node 24.x; build `npm run build`, output `dist` (Vite defaults).

## 7. Requests to other packages

1. **B2:** repeat the shell-side runtime test against the real `useDemoQuery`. While `run-active`, X1 and X2 go out and no wallet read does. B1's version (`runStatus.test.tsx`, "shell side only: ...") uses a stand-in.
2. **B2:** set `meta: { tracksConnection: false }` on every query in `useDemoQuery.ts`, and on any other demo request that goes through the query cache. Without it, a failed X1 raises connection-lost and a successful X1 clears it (`connection.ts:20`).
3. **B2:** keep each X1 and X2 request call on one line with its path (check a), name the two paths nowhere else (check b), and call a freeze gate in every module that imports values from `demo/client` (check c).
4. **The user:** at I1, check the Vercel proxy timeout and whether external rewrites ever retry (CC-147), and that the project's root directory is `frontend` with Node 24.x.
