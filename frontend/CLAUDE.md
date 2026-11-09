# Frontend

Spec: `DESIGN.md` (visual) and `SCREENS.md` (behaviour). Both are read-only (root rule 7).

## Commands (run from `frontend/`, fnm active)

```bash
npm run dev          # Vite, proxies /api to WALLET_API_TARGET (default http://localhost:8000, D192)
npm run dev:mock     # MSW mock API, no backend needed; scenario picker in the dev toolbar
npm test             # vitest run (jsdom)
npm run typecheck
npm run build
npm run gen:api      # regenerate src/api/schema.d.ts after a contract change
```

## Layout

- `src/lib/`: framework-free helpers. `money.ts` (decimal strings, BigInt sen), `api.ts` (client, 5s timeout, error classification), `reads.ts`.
- `src/app/`: providers, shell, queries, `useWalletQuery`.
- `src/outcome/`: the shared send/top-up state machine (SCREENS.md 2.1).
- `src/pages/`: one file per route. `src/components/`: grouped by role.
- `src/mocks/`: MSW handlers, in-memory db, scenarios (`normal`, `slow`, `timeout`, `db-unavailable`, ...).
- `src/test/`: `setup.ts`, `renderApp.tsx` (renders the full app against the mock db), `guards.test.ts`, `acceptance.test.tsx`.

## Enforced by `src/test/guards.test.ts`

- No raw hex outside `styles/tokens.css`, no `dark:`, no `Number(` or `parseFloat(`, no `type="number"`, exact pins only.
- Every read goes through `useWalletQuery` (CC-044, read freeze). Direct `useQuery` fails the test; the L1 poll is the only exception.
- `msw` may be imported only from `src/mocks/` and tests.

## Gotchas

- Tests run MSW with `onUnhandledRequest: "error"`. Any request without a handler fails the test.
- Page-level tests use `renderApp({ path, scenario, overrides })` from `src/test/renderApp.tsx`, not a bare `render`.
- `setup.ts` supplies `matchMedia`, `<dialog>` and popover for jsdom 30 (CC-031). Don't add them per test.
- Writes use client-generated IDs. After "Not sent", the ID is carried to every later attempt (CC-046, CC-049). Never generate a fresh ID on resend.
- A success counts as `sent` only if the returned `id` matches the one sent (CC-045).
- `src/api/schema.d.ts` and `public/mockServiceWorker.js` are generated. Don't edit them.
