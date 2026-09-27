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
