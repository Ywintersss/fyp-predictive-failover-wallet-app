# Phase C Screens Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** All nine wallet routes from SCREENS.md, running against MSW mocks with the eight failure scenarios, on top of the Phase B foundation at tag `checkpoint-b`.

**Architecture:**
- **Mocks:** `src/mocks/` holds an in-memory database with a primary and a replica copy, handlers typed from `schema.d.ts`, and a scenario layer that wraps every handler. The browser starts the MSW worker only when `VITE_API_MOCK` is `"true"` (or `vite --mode mock`). Tests use the same handlers through `msw/node`.
- **App state:** small providers in `src/app/`. They cover the API client, run status and read freeze, the active account, connection-lost tracking and read-your-writes balances. Each is created per app instance, so every test gets fresh state.
- **Reads:** reads go through `useWalletQuery`, the one place the read freeze is enforced. Money-moving writes go through the outcome state machine in `src/outcome/`, which `/send` and `/topup` share.
- **Screens:** one file per route in `src/pages/`, each under a route-level error boundary inside the shell.

**Tech Stack:** as Phase B, plus `msw` 2.15.0. Node 24 LTS (fnm), Vite 8.3.1, React 19.3.0, TypeScript 5.9.3, Tailwind 4.3.3, react-router 8.4.0, TanStack Query 5.104.0, openapi-fetch 0.17.0, Vitest 5.0.2 with jsdom 30.1.1 and Testing Library (`fireEvent`, no user-event).

**Spec:** `docs/CC_KICKOFF.md` Sections 3 and 8 (the brief). `frontend/SCREENS.md` (all of it). `frontend/DESIGN.md` Sections 7 to 13. Contract: `contract/openapi.json` at tag `checkpoint-b`. Decisions: `docs/dev-notes/checkpoint-a.md`, `checkpoint-b.md` (CC-040 is part of this phase's scope).

## Global Constraints

- **Node and shell:** run every `npm` and `npx` command from `frontend/` in a shell where fnm is active (`node --version` prints `v24.x`). In Git Bash: `source ../.superpowers/sdd/2026-09-26-phase-b-frontend-foundation/env.sh`.
- **Exact pins:** `msw` 2.15.0 is the only new package (brief 5.2). Install with `npm install --save-dev --save-exact msw@2.15.0` after its log entry is written. No `^` or `~`.
- **Money** is a decimal string everywhere. Never `parseFloat(`, `Number(` or unary `+` on money; the guard test fails on any `Number(` in `src`, money or not. Compare in sen with `BigInt` through `src/lib/money.ts`. The mock database stores sen as `bigint` and writes 4-decimal strings (`"1250.0000"`), like the real contract.
- **Requests:** every request goes through the one client from `createApiClient` (5s `AbortSignal.timeout`). Nothing retries. TanStack Query keeps `retry: false`, `refetchOnWindowFocus: false`, and gains `refetchOnReconnect: false` (CC-040).
- **Read freeze (SCREENS.md 1.6):** while L1 reports `running`, and before L1 has answered once, no request is made except L1. Every read uses `useWalletQuery`. Every user-triggered request (A2 lookup, Q4 search, T3 check, N3, T1, T2, A1) sits behind a control that is disabled while frozen, with a reason line.
- **Outcome rule:** no response, a timeout, an unreadable body or a success body whose `id` differs from the ID sent is `unknown`, never `failed` (SCREENS.md 2.2, CC-040).
- **Types:** API types come only from `src/api/schema.d.ts`. Never edit it. Mock fixtures are typed with `components["schemas"][...]`.
- **Styling:** semantic token utilities only. No raw hex outside `tokens.css`. No `dark:`. No `type="number"`. No `w-`, `h-`, `size-`, `max-w-`, `min-w-`, `max-h-`, `min-h-` with `xs`, `sm`, `md`, `lg`, `xl` (CC-032). Forms use `max-w-form`, tables `max-w-table`.
- **Visual rules:** one primary button per view, status is icon plus word, amounts signed (`+RM 250.00`, `-RM 250.00`), no shadows or gradients.
- **Copy (DESIGN.md 9):** sentence case, no "please", no exclamation marks, no "successfully". Errors say what happened, then what to do. Say "No money moved" whenever it is certain. "RM" in the UI, "MYR" only in the open-account currency field.
- **Code style:** TypeScript only (the generated `public/mockServiceWorker.js` is the one exception, logged). Arrow function components, camelCase, no silent failures (every caught error is shown or logged), comments on critical sections.
- **Commits:** one per brief step, message `phase-c/<step>: <summary>`, ending with `Co-Authored-By: Claude <claude@anthropic.com>`. Step 8 is split into `phase-c/8a` to `phase-c/8h`, one per route 4.1 to 4.8; route 4.9 is built with the shell in Task 4 (CC-043, CC-047). Commit on `main`.
- **Notes:** entries go at the end of `docs/dev-notes/checkpoint-c.md` (created in Task 1). Numbering continues from CC-041. The entry templates in this plan show the date 2026-09-26; write the date the entry is actually made. Keep **Current state** in `docs/dev-notes/IMPLEMENTATION_NOTES.md` up to date and add the new file to its Entries table.
- **Skills:** before Task 4, load `frontend-design:frontend-design` and `ui-ux-pro-max:ui-ux-pro-max`, as the user asked. DESIGN.md wins over any suggestion from either skill.
- **Test helpers:** integration tests render the real routes with `renderApp()` from `src/test/renderApp.tsx`. It uses a 200ms client timeout, a 20ms `slow` delay and long poll intervals unless a test overrides them.

## Review Focus

1. **A replica that answers with an older balance after a write** (`replica-lag`). The balance must keep the value from the write response, and the older read must not flicker onto the screen. Pinned in Task 6 and Task 8b.
2. **The same ID reused after a "Not sent" check.** A resend after `not_sent` must reuse the original transaction ID, even after the person edits and reviews again, so a late commit of the first attempt cannot pay twice. Pinned in Task 7.
3. **A write that lands while the run lock switches on.** It must finish and show its outcome. "Check status" and new sends stay disabled until the run ends, and nothing but L1 is requested meanwhile. Pinned in Task 8b (the in-flight write) and Tasks 5 and 9 (the freeze).
4. **Malformed money from the API** (`"12abc"` as a balance). It must hit the route error boundary with the shell still usable, not blank the whole app. Pinned in Task 8a and Task 8b.
5. **Storage that throws or holds junk** (`vl-active-account`, `vl-session-attempts`, `vl-mock-scenario`). The app must fall back to a clean state with a console warning, never crash. Pinned in Task 2, Task 4 and Task 7.

---

## File structure

```
frontend/
├── package.json                       Task 1 (msw, dev:mock script)
├── vite.config.ts                     Task 1 (mode "mock")
├── public/mockServiceWorker.js        Task 1 (generated by `msw init`)
└── src/
    ├── main.tsx                       Task 1 (start the worker before render)
    ├── App.tsx                        Task 4
    ├── config.ts                      Task 2 (debug and mock flags)
    ├── routes.tsx                     Task 4, then each Task 8x
    ├── lib/
    │   ├── api.ts                     Task 3 (request log), Task 7 (id match, T3 check)
    │   ├── reads.ts                   Task 4 (ReadError, runRead)
    │   ├── queryClient.ts             Task 4 (cache hooks), Task 5 (refetchOnReconnect)
    │   ├── storage.ts                 Task 2
    │   ├── ids.ts                     Task 4 (isUuid)
    │   ├── instants.ts                Task 6
    │   ├── months.ts                  Task 8a
    │   └── relativeTime.ts            Task 8f
    ├── mocks/
    │   ├── fixtures.ts                Task 1
    │   ├── db.ts                      Task 1 (replica pause in Task 2)
    │   ├── handlers.ts                Task 1, scenario layer in Task 2
    │   ├── scenarios.ts               Task 2
    │   └── browser.ts                 Task 1
    ├── app/
    │   ├── ApiContext.tsx             Task 4
    │   ├── AppConfig.tsx              Task 4 (poll intervals)
    │   ├── AppProviders.tsx           Task 4, 5, 6
    │   ├── connection.ts              Task 4
    │   ├── queries.ts                 Task 4, extended in 5, 6, 8a to 8h
    │   ├── useWalletQuery.ts          Task 4, freeze in Task 5
    │   ├── activeAccount.tsx          Task 4
    │   ├── RequireAccount.tsx         Task 4
    │   ├── Shell.tsx                  Task 4, run lock in Task 5
    │   ├── MainNav.tsx                Task 4
    │   ├── AccountSwitcher.tsx        Task 4
    │   ├── NotificationBell.tsx       Task 4
    │   ├── RouteError.tsx             Task 4
    │   ├── runStatus.tsx              Task 5
    │   ├── balances.tsx               Task 6
    │   └── history.tsx                Task 8a (shared columns)
    ├── outcome/
    │   ├── machine.ts                 Task 7
    │   ├── messages.ts                Task 7
    │   ├── sessionAttempts.ts         Task 7
    │   ├── useMoneyRequest.ts         Task 7
    │   └── OutcomePanel.tsx           Task 7
    ├── components/failover/
    │   ├── DebugDetails.tsx           Task 3
    │   └── UnknownOutcome.tsx         Task 7 (neutral default, disabled reason)
    ├── dev/DevToolbar.tsx             Task 2
    ├── pages/                         Task 4 (not found, open-account note), Tasks 8a to 8h
    └── test/
        ├── setup.ts                   Task 1 (MSW server lifecycle, storage reset)
        ├── server.ts                  Task 1
        └── renderApp.tsx              Task 4
```

Test files sit next to the code they test, as in Phase B.

---
### Task 1: MSW, mock database and handlers (brief step 1)

**Files:**
- Create: `docs/dev-notes/checkpoint-c.md`
- Modify: `docs/dev-notes/IMPLEMENTATION_NOTES.md` (Current state, Entries table)
- Modify: `frontend/package.json` (msw, `dev:mock`), `frontend/tsconfig.json`, `frontend/vite.config.ts`, `frontend/src/main.tsx`, `frontend/src/test/setup.ts`
- Create: `frontend/public/mockServiceWorker.js` (generated)
- Create: `frontend/src/mocks/fixtures.ts`, `frontend/src/mocks/db.ts`, `frontend/src/mocks/handlers.ts`, `frontend/src/mocks/browser.ts`, `frontend/src/test/server.ts`
- Test: `frontend/src/mocks/db.test.ts`, `frontend/src/mocks/handlers.test.ts`, `frontend/vite.config.test.ts`

**Interfaces:**
- Consumes: `createApiClient({ baseUrl, fetch, timeoutMs })` and `ApiClient` from `src/lib/api.ts`; `formatMoney`, `TOPUP_CAP_SEN` from `src/lib/money.ts`; `components` from `src/api/schema.d.ts`.
- Produces:
  - `FIXTURE_IDS: { aisyah, daniel, mei, ravi, hana }` (UUID strings). Aisyah "Aisyah Rahman" has RM 1,250.00, 24 history rows and two unread notifications. Daniel Tan, Mei Ling Wong and Ravi Kumar are recipients. Nur Hana has RM 0.00 and no history.
  - `createMockDb(): MockDb`. Writes: `transfer(body: unknown)`, `topup(body: unknown)`, `createAccount(body: unknown)`, each returning `DbResult<T>`. Reads: `getAccount(id, view)`, `getTransaction(id, view)` (each `T | undefined`); `listAccounts(limit, cursor)`, `history(accountId, direction: "in" | "out" | null, limit, cursor)`, `summary(accountId, month)`, `recipients(accountId, limit)`, `exportCsv(accountId, from, to)`, `notifications(accountId, limit, cursor)`, `markRead(accountId, upToId)`, each returning `DbResult<T>`. Replica control: `setReplicaPaused(paused: boolean)`. `view` is `"primary" | "replica"`. Query reads use the replica.
  - `DbResult<T> = { ok: true; status: 200 | 201; body: T } | { ok: false; status: 404 | 409 | 422; code: ErrorCode; message: string }`.
  - `RouteId` (union of the 16 endpoint IDs), `createHandlers(db: MockDb): HttpHandler[]`, `errorBody(code, message): ErrorEnvelope` from `src/mocks/handlers.ts`.
  - `server` (msw/node), `requestLog: string[]` (entries like `"GET /api/loadgen/status"`), `resetRequestLog()`, `testApiClient(timeoutMs = 200): ApiClient` from `src/test/server.ts`.

- [ ] **Step 1: Log the dependency and open the Phase C notes file**

Create `docs/dev-notes/checkpoint-c.md`:

```markdown
# Implementation notes: Phase C (screens)

### CC-041 · Dependency added · Phase C · 2026-09-26
- **What:** `msw` 2.15.0 as a dev dependency with an exact pin (brief 5.2). `npx msw init public --save` generates `public/mockServiceWorker.js` and records `"msw": { "workerDirectory": ["public"] }` in `package.json`. The worker file is generated JavaScript. It is committed like `schema.d.ts` and never edited by hand. `npm run dev:mock` runs `vite --mode mock`, which sets `VITE_API_MOCK` to `"true"` through `define` and turns the `/api` proxy off.
- **Why:** Brief 8.1 step 1. CC-030 deferred the install to this phase.
- **Alternatives:** A committed `.env.mock` file (rejected: the project never commits `.env` files). Setting the variable in the shell (works, but the syntax differs between PowerShell and Bash).
- **Affects:** `frontend/package.json`, `frontend/public/mockServiceWorker.js`, `frontend/vite.config.ts`, `frontend/src/main.tsx`
- **Needs review:** No
```

In `docs/dev-notes/IMPLEMENTATION_NOTES.md`, set Current state to:

```markdown
- Phase: C in progress
- Last checkpoint: B (2026-09-26), approved and tagged `checkpoint-b`
- Waiting on the user: nothing
- Open review items: none
```

and add this row to the Entries table:

```markdown
| C: screens | [checkpoint-c.md](checkpoint-c.md) | CC-041 onwards |
```

- [ ] **Step 2: Install msw and generate the worker**

Run (from `frontend/`):

```bash
npm install --save-dev --save-exact msw@2.15.0
npx msw init public --save
```

Expected: `package.json` lists `"msw": "2.15.0"` under `devDependencies` and has an `"msw": { "workerDirectory": ["public"] }` block. `public/mockServiceWorker.js` exists. Add the script to `package.json` `scripts`:

```json
"dev:mock": "vite --mode mock",
```

- [ ] **Step 3: Write the failing mock database tests**

Create `frontend/src/mocks/db.test.ts`:

```ts
// @vitest-environment node
import { describe, expect, test } from "vitest";
import { createMockDb } from "./db";
import { FIXTURE_IDS } from "./fixtures";

const { aisyah, daniel, hana } = FIXTURE_IDS;
const TRANSFER_ID = "7f1c2b3a-4d5e-4f60-8a71-b2c3d4e5f607";
const transferBody = (overrides: Record<string, unknown> = {}) => ({
  id: TRANSFER_ID,
  from_account_id: aisyah,
  to_account_id: daniel,
  amount: "250.00",
  reference: "Rent",
  ...overrides,
});

describe("transfers", () => {
  test("a transfer moves money on the primary and returns 201 with 4-decimal amounts", () => {
    const db = createMockDb();
    const result = db.transfer(transferBody());
    expect(result).toMatchObject({ ok: true, status: 201, body: { amount: "250.0000", from_balance_after: "1000.0000" } });
    expect(db.getAccount(daniel, "primary")?.balance).toBe("1080.5000");
  });

  test("the same ID and payload returns 200 and the original result, and moves nothing", () => {
    const db = createMockDb();
    const first = db.transfer(transferBody());
    const repeat = db.transfer(transferBody({ amount: "250.0" }));
    expect(repeat).toEqual({ ...first, status: 200 });
    expect(db.getAccount(aisyah, "primary")?.balance).toBe("1000.0000");
  });

  test("the same ID with a different payload is 409 IDEMPOTENCY_CONFLICT", () => {
    const db = createMockDb();
    db.transfer(transferBody());
    expect(db.transfer(transferBody({ amount: "10.00" }))).toMatchObject({ ok: false, status: 409, code: "IDEMPOTENCY_CONFLICT" });
  });

  test.each([
    [{ amount: "5000.00" }, 422, "INSUFFICIENT_FUNDS"],
    [{ to_account_id: aisyah }, 422, "SAME_ACCOUNT"],
    [{ to_account_id: "0f0e0d0c-0b0a-4908-8706-050403020100" }, 404, "ACCOUNT_NOT_FOUND"],
    [{ amount: "1.234" }, 422, "VALIDATION_ERROR"],
    [{ amount: 250 }, 422, "VALIDATION_ERROR"],
    [{ amount: "0.00" }, 422, "VALIDATION_ERROR"],
    [{ reference: "x".repeat(141) }, 422, "VALIDATION_ERROR"],
    [{ id: "not-a-uuid" }, 422, "VALIDATION_ERROR"],
  ])("%j is rejected with %s %s and writes nothing", (overrides, status, code) => {
    const db = createMockDb();
    expect(db.transfer(transferBody(overrides))).toMatchObject({ ok: false, status, code });
    expect(db.getAccount(aisyah, "primary")?.balance).toBe("1250.0000");
  });

  test("the recipient gets an unread notification", () => {
    const db = createMockDb();
    db.transfer(transferBody());
    const page = db.notifications(daniel, 20, null);
    expect(page.ok && page.body.items[0]?.message).toBe("Aisyah Rahman sent you RM\u00a0250.00");
    expect(page.ok && page.body.unread_count).toBe(1);
  });
});

describe("top-ups and accounts", () => {
  const TOPUP_ID = "8a2b3c4d-5e6f-4a70-9b81-c2d3e4f50617";

  test("a top-up adds money and returns balance_after and updated_at", () => {
    const db = createMockDb();
    const result = db.topup({ id: TOPUP_ID, account_id: hana, amount: "500.00" });
    expect(result).toMatchObject({ ok: true, status: 201, body: { balance_after: "500.0000" } });
    expect(result.ok && result.body.updated_at).toBe(db.getAccount(hana, "primary")?.updated_at);
  });

  test("a top-up above RM 10,000.00 is a validation error", () => {
    const db = createMockDb();
    expect(db.topup({ id: TOPUP_ID, account_id: hana, amount: "10000.01" })).toMatchObject({ ok: false, code: "VALIDATION_ERROR" });
  });

  test("an account opened with a client ID can be repeated safely", () => {
    const db = createMockDb();
    const body = { id: "9b3c4d5e-6f70-4b81-8c92-d3e4f5061728", owner_name: "Farah Aziz", currency: "MYR" };
    expect(db.createAccount(body)).toMatchObject({ ok: true, status: 201, body: { id: body.id, balance: "0.0000" } });
    expect(db.createAccount(body)).toMatchObject({ ok: true, status: 200 });
    expect(db.createAccount({ ...body, owner_name: "Someone Else" })).toMatchObject({ ok: false, status: 409 });
  });
});

describe("queries", () => {
  test("history pages newest first, 20 at a time, with a cursor", () => {
    const db = createMockDb();
    const first = db.history(aisyah, null, 20, null);
    expect(first.ok && first.body.items).toHaveLength(20);
    const cursor = first.ok ? first.body.next_cursor : null;
    expect(cursor).not.toBeNull();
    const second = db.history(aisyah, null, 20, cursor);
    expect(second.ok && second.body.items).toHaveLength(4);
    expect(second.ok && second.body.next_cursor).toBeNull();
  });

  test("direction in covers received transfers and top-ups; out covers sent transfers (G10)", () => {
    const db = createMockDb();
    const inRows = db.history(aisyah, "in", 100, null);
    const outRows = db.history(aisyah, "out", 100, null);
    expect(inRows.ok && new Set(inRows.body.items.map((row) => row.direction))).toEqual(new Set(["received", "topup"]));
    expect(outRows.ok && new Set(outRows.body.items.map((row) => row.direction))).toEqual(new Set(["sent"]));
  });

  test("money in includes top-ups", () => {
    const db = createMockDb();
    const month = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kuala_Lumpur", year: "numeric", month: "2-digit" }).format(new Date());
    db.topup({ id: "8a2b3c4d-5e6f-4a70-9b81-c2d3e4f50617", account_id: hana, amount: "75.00" });
    expect(db.summary(hana, month)).toMatchObject({ ok: true, body: { money_in: "75.0000", money_out: "0.0000", time_zone: "Asia/Kuala_Lumpur" } });
  });

  test("an unknown account is a 404 on the query endpoints", () => {
    const db = createMockDb();
    expect(db.history("0f0e0d0c-0b0a-4908-8706-050403020100", null, 20, null)).toMatchObject({ ok: false, status: 404 });
  });

  test("recent recipients are distinct, newest first, and exclude top-ups", () => {
    const db = createMockDb();
    const list = db.recipients(aisyah, 5);
    expect(list.ok ? list.body.items.map((item) => item.owner_name) : []).toEqual(["Mei Ling Wong", "Ravi Kumar"]);
  });
});

describe("replica", () => {
  test("the replica follows the primary after each write", () => {
    const db = createMockDb();
    db.transfer(transferBody());
    expect(db.getAccount(aisyah, "replica")?.balance).toBe("1000.0000");
  });

  test("a paused replica keeps the older balance and updated_at until it resumes", () => {
    const db = createMockDb();
    const before = db.getAccount(aisyah, "replica");
    db.setReplicaPaused(true);
    db.transfer(transferBody());
    expect(db.getAccount(aisyah, "replica")).toEqual(before);
    expect(db.getTransaction(TRANSFER_ID, "replica")).toBeUndefined();
    expect(db.getTransaction(TRANSFER_ID, "primary")?.to_name).toBe("Daniel Tan");
    db.setReplicaPaused(false);
    expect(db.getAccount(aisyah, "replica")?.balance).toBe("1000.0000");
  });
});
```

- [ ] **Step 4: Run it to verify it fails**

Run: `npx vitest run src/mocks/db.test.ts`
Expected: FAIL, "Failed to resolve import ./db" (the module does not exist yet).

- [ ] **Step 5: Write the fixtures**

Create `frontend/src/mocks/fixtures.ts`:

```ts
/**
 * Seed data for the mock API (brief 8.1 step 1): one active account with history, accounts to
 * send to, and notifications. Times are relative to "now" so this month's totals are never empty.
 */
export const FIXTURE_IDS = {
  aisyah: "4b1f0c52-6a3e-4d8b-9c21-7e5a1d9f3b60",
  daniel: "9e2d7a14-3c85-4f06-b1a7-52c8e0f4d913",
  mei: "c3a85e70-1b24-4d9f-8e63-0a7b5c2d1f48",
  ravi: "71f4b2c9-8d06-4e3a-a5b1-6c9e2f0d8a37",
  hana: "e6c0d3a8-5f17-4b92-8d4e-3a1b9c7f2e05",
} as const;

export type SeedAccount = { id: string; ownerName: string; balanceSen: bigint };
export type SeedTransaction = {
  id: string;
  kind: "transfer" | "topup";
  fromAccountId: string | null;
  toAccountId: string;
  amountSen: bigint;
  reference: string | null;
  createdAtMs: number;
};

export const SEED_ACCOUNTS: readonly SeedAccount[] = [
  { id: FIXTURE_IDS.aisyah, ownerName: "Aisyah Rahman", balanceSen: 125_000n },
  { id: FIXTURE_IDS.daniel, ownerName: "Daniel Tan", balanceSen: 83_050n },
  { id: FIXTURE_IDS.mei, ownerName: "Mei Ling Wong", balanceSen: 210_000n },
  { id: FIXTURE_IDS.ravi, ownerName: "Ravi Kumar", balanceSen: 4_525n },
  { id: FIXTURE_IDS.hana, ownerName: "Nur Hana", balanceSen: 0n },
];

const HOUR_MS = 3_600_000;
const seedId = (prefix: string, index: number): string => `${prefix}-0000-4000-8000-${String(index + 1).padStart(12, "0")}`;

/** 24 rows for Aisyah, one every 30 hours going back: received, sent, top-up, sent. */
export const seedTransactions = (nowMs: number): SeedTransaction[] =>
  Array.from({ length: 24 }, (_, index): SeedTransaction => {
    const createdAtMs = nowMs - (index + 1) * 30 * HOUR_MS;
    const id = seedId("00000000", index);
    switch (index % 4) {
      case 0:
        return { id, kind: "transfer", fromAccountId: FIXTURE_IDS.daniel, toAccountId: FIXTURE_IDS.aisyah, amountSen: 12_000n, reference: "Dinner", createdAtMs };
      case 1:
        return { id, kind: "transfer", fromAccountId: FIXTURE_IDS.aisyah, toAccountId: FIXTURE_IDS.mei, amountSen: 4_550n, reference: "Groceries", createdAtMs };
      case 2:
        return { id, kind: "topup", fromAccountId: null, toAccountId: FIXTURE_IDS.aisyah, amountSen: 20_000n, reference: null, createdAtMs };
      default:
        return { id, kind: "transfer", fromAccountId: FIXTURE_IDS.aisyah, toAccountId: FIXTURE_IDS.ravi, amountSen: 1_500n, reference: null, createdAtMs };
    }
  });

/** Notification IDs for the received rows. */
export const seedNotificationId = (index: number): string => seedId("10000000", index);
```

- [ ] **Step 6: Write the mock database**

Create `frontend/src/mocks/db.ts`:

```ts
import type { components } from "../api/schema";
import { formatMoney, TOPUP_CAP_SEN } from "../lib/money";
import { FIXTURE_IDS, SEED_ACCOUNTS, seedNotificationId, seedTransactions } from "./fixtures";

type Schemas = components["schemas"];
export type ErrorCode = Schemas["ErrorCode"];
export type View = "primary" | "replica";
export type DbResult<T> =
  | { ok: true; status: 200 | 201; body: T }
  | { ok: false; status: 404 | 409 | 422; code: ErrorCode; message: string };

type AccountRow = { id: string; ownerName: string; balanceSen: bigint; createdAt: string; updatedAt: string };
type TxRow = {
  id: string;
  kind: "transfer" | "topup";
  fromAccountId: string | null;
  toAccountId: string;
  amountSen: bigint;
  reference: string | null;
  createdAt: string;
};
type NotificationRow = { id: string; accountId: string; transactionId: string; message: string; amountSen: bigint; read: boolean; createdAt: string };
type State = { accounts: Map<string, AccountRow>; transactions: TxRow[] };
type IdempotencyRecord = { payload: string; body: unknown };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const REQUEST_AMOUNT = /^(0|[1-9][0-9]*)(?:\.([0-9]{1,2}))?$/;
const DATE = /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/;
const TIME_ZONE = "Asia/Kuala_Lumpur";
const klMonth = new Intl.DateTimeFormat("en-CA", { timeZone: TIME_ZONE, year: "numeric", month: "2-digit" });
const klDate = new Intl.DateTimeFormat("en-CA", { timeZone: TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit" });

/** Sen to the wire format of a response: 4 decimals, like NUMERIC(19,4). */
export const senToWire = (sen: bigint): string => `${(sen / 100n).toString()}.${(sen % 100n).toString().padStart(2, "0")}00`;

/** A request amount: a string with at most 2 decimals, above zero. JSON numbers are rejected (contract rule 1). */
const parseRequestAmount = (value: unknown): bigint | null => {
  if (typeof value !== "string") return null;
  const match = REQUEST_AMOUNT.exec(value);
  if (!match) return null;
  const sen = BigInt(match[1] ?? "0") * 100n + BigInt((match[2] ?? "").padEnd(2, "0"));
  return sen > 0n ? sen : null;
};

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
const isUuid = (value: unknown): value is string => typeof value === "string" && UUID.test(value);
const invalid = <T>(message: string): DbResult<T> => ({ ok: false, status: 422, code: "VALIDATION_ERROR", message });
const notFound = <T>(code: ErrorCode, message: string): DbResult<T> => ({ ok: false, status: 404, code, message });
const cloneState = (state: State): State => ({
  accounts: new Map([...state.accounts].map(([id, row]) => [id, { ...row }])),
  transactions: state.transactions.map((row) => ({ ...row })),
});
const newestFirst = <T extends { createdAt: string; id: string }>(rows: T[]): T[] =>
  [...rows].sort((a, b) => (a.createdAt === b.createdAt ? b.id.localeCompare(a.id) : b.createdAt.localeCompare(a.createdAt)));

/** Offset cursors. The UI treats them as opaque and only passes them back. */
const paginate = <T>(rows: T[], limit: number, cursor: string | null): { items: T[]; next_cursor: string | null } | null => {
  const offset = cursor === null ? 0 : parseInt(cursor, 10);
  if (!Number.isInteger(offset) || offset < 0) return null;
  return { items: rows.slice(offset, offset + limit), next_cursor: offset + limit < rows.length ? String(offset + limit) : null };
};

export const createMockDb = () => {
  // Strictly increasing timestamps, so two writes in one millisecond still order correctly.
  let lastMs = 0;
  const tick = (): string => {
    lastMs = Math.max(Date.now(), lastMs + 1);
    return new Date(lastMs).toISOString();
  };

  const nowMs = Date.now();
  const seedTime = new Date(nowMs - 60 * 24 * 3_600_000).toISOString();
  const primary: State = {
    accounts: new Map(
      SEED_ACCOUNTS.map((seed) => [seed.id, { id: seed.id, ownerName: seed.ownerName, balanceSen: seed.balanceSen, createdAt: seedTime, updatedAt: seedTime }]),
    ),
    transactions: seedTransactions(nowMs).map((seed) => ({
      id: seed.id,
      kind: seed.kind,
      fromAccountId: seed.fromAccountId,
      toAccountId: seed.toAccountId,
      amountSen: seed.amountSen,
      reference: seed.reference,
      createdAt: new Date(seed.createdAtMs).toISOString(),
    })),
  };
  const ownerName = (id: string | null): string | null => (id === null ? null : (primary.accounts.get(id)?.ownerName ?? null));
  // One notification per transfer Aisyah received; the two newest start unread.
  const notificationRows: NotificationRow[] = newestFirst(
    primary.transactions.filter((row) => row.kind === "transfer" && row.toAccountId === FIXTURE_IDS.aisyah),
  ).map((row, index) => ({
    id: seedNotificationId(index),
    accountId: row.toAccountId,
    transactionId: row.id,
    message: `${ownerName(row.fromAccountId) ?? "Someone"} sent you ${formatMoney(senToWire(row.amountSen))}`,
    amountSen: row.amountSen,
    read: index >= 2,
    createdAt: row.createdAt,
  }));
  const idempotency = new Map<string, IdempotencyRecord>();
  let replica = cloneState(primary);
  let replicaPaused = false;

  const stateFor = (view: View): State => (view === "primary" ? primary : replica);
  const syncReplica = (): void => {
    if (!replicaPaused) replica = cloneState(primary);
  };

  const toAccount = (row: AccountRow): Schemas["Account"] => ({
    id: row.id,
    owner_name: row.ownerName,
    currency: "MYR",
    balance: senToWire(row.balanceSen),
    created_at: row.createdAt,
    updated_at: row.updatedAt,
  });

  const toTransaction = (row: TxRow, state: State): Schemas["Transaction"] => ({
    id: row.id,
    kind: row.kind,
    from_account_id: row.fromAccountId,
    from_name: row.fromAccountId === null ? null : (state.accounts.get(row.fromAccountId)?.ownerName ?? null),
    to_account_id: row.toAccountId,
    to_name: state.accounts.get(row.toAccountId)?.ownerName ?? "",
    amount: senToWire(row.amountSen),
    reference: row.reference,
    created_at: row.createdAt,
  });

  const historyRow = (row: TxRow, accountId: string, state: State): Schemas["HistoryRow"] => {
    const direction: Schemas["HistoryDirection"] = row.kind === "topup" ? "topup" : row.fromAccountId === accountId ? "sent" : "received";
    const counterpartyId = direction === "topup" ? null : direction === "sent" ? row.toAccountId : row.fromAccountId;
    return {
      id: row.id,
      direction,
      counterparty_id: counterpartyId,
      counterparty_name: counterpartyId === null ? null : (state.accounts.get(counterpartyId)?.ownerName ?? null),
      amount: senToWire(row.amountSen),
      reference: row.reference,
      created_at: row.createdAt,
    };
  };

  const involving = (state: State, accountId: string): TxRow[] =>
    state.transactions.filter((row) => row.fromAccountId === accountId || row.toAccountId === accountId);

  /** Idempotency (contract rule 4): the same ID and payload returns 200 and the original body. */
  const replay = <T>(id: string, payload: string): DbResult<T> | null => {
    const record = idempotency.get(id);
    if (!record) return null;
    if (record.payload !== payload) {
      return { ok: false, status: 409, code: "IDEMPOTENCY_CONFLICT", message: "This ID was already used with a different payload." };
    }
    return { ok: true, status: 200, body: record.body as T };
  };

  const transfer = (input: unknown): DbResult<Schemas["Transfer"]> => {
    if (!isRecord(input) || !isUuid(input.id) || !isUuid(input.from_account_id) || !isUuid(input.to_account_id)) {
      return invalid("id, from_account_id and to_account_id must be UUIDs.");
    }
    const amountSen = parseRequestAmount(input.amount);
    if (amountSen === null) return invalid("amount must be a decimal string above 0 with at most 2 decimals.");
    const reference = input.reference ?? null;
    if (reference !== null && (typeof reference !== "string" || reference.length > 140)) return invalid("reference must be at most 140 characters.");
    const payload = JSON.stringify(["transfer", input.from_account_id, input.to_account_id, amountSen.toString(), reference]);
    const repeated = replay<Schemas["Transfer"]>(input.id, payload);
    if (repeated) return repeated;
    if (input.from_account_id === input.to_account_id) {
      return { ok: false, status: 422, code: "SAME_ACCOUNT", message: "Sender and receiver are the same account." };
    }
    const from = primary.accounts.get(input.from_account_id);
    const to = primary.accounts.get(input.to_account_id);
    if (!from || !to) return notFound("ACCOUNT_NOT_FOUND", "Account not found.");
    if (from.balanceSen < amountSen) return { ok: false, status: 422, code: "INSUFFICIENT_FUNDS", message: "Not enough money in the sending account." };
    // Critical: one "transaction" in the mock too: deduct, credit and record together.
    const at = tick();
    from.balanceSen -= amountSen;
    to.balanceSen += amountSen;
    from.updatedAt = at;
    to.updatedAt = at;
    primary.transactions.push({ id: input.id, kind: "transfer", fromAccountId: from.id, toAccountId: to.id, amountSen, reference, createdAt: at });
    notificationRows.push({
      id: crypto.randomUUID(),
      accountId: to.id,
      transactionId: input.id,
      message: `${from.ownerName} sent you ${formatMoney(senToWire(amountSen))}`,
      amountSen,
      read: false,
      createdAt: at,
    });
    const body: Schemas["Transfer"] = {
      id: input.id,
      from_account_id: from.id,
      to_account_id: to.id,
      amount: senToWire(amountSen),
      reference,
      from_balance_after: senToWire(from.balanceSen),
      updated_at: at,
      created_at: at,
    };
    idempotency.set(input.id, { payload, body });
    syncReplica();
    return { ok: true, status: 201, body };
  };

  const topup = (input: unknown): DbResult<Schemas["TopUp"]> => {
    if (!isRecord(input) || !isUuid(input.id) || !isUuid(input.account_id)) return invalid("id and account_id must be UUIDs.");
    const amountSen = parseRequestAmount(input.amount);
    if (amountSen === null) return invalid("amount must be a decimal string above 0 with at most 2 decimals.");
    if (amountSen > TOPUP_CAP_SEN) return invalid("top-up amount must not exceed 10000.00");
    const payload = JSON.stringify(["topup", input.account_id, amountSen.toString()]);
    const repeated = replay<Schemas["TopUp"]>(input.id, payload);
    if (repeated) return repeated;
    const account = primary.accounts.get(input.account_id);
    if (!account) return notFound("ACCOUNT_NOT_FOUND", "Account not found.");
    const at = tick();
    account.balanceSen += amountSen;
    account.updatedAt = at;
    primary.transactions.push({ id: input.id, kind: "topup", fromAccountId: null, toAccountId: account.id, amountSen, reference: null, createdAt: at });
    const body: Schemas["TopUp"] = {
      id: input.id,
      account_id: account.id,
      amount: senToWire(amountSen),
      balance_after: senToWire(account.balanceSen),
      updated_at: at,
      created_at: at,
    };
    idempotency.set(input.id, { payload, body });
    syncReplica();
    return { ok: true, status: 201, body };
  };

  const createAccount = (input: unknown): DbResult<Schemas["Account"]> => {
    if (!isRecord(input)) return invalid("Body must be a JSON object.");
    const name = input.owner_name;
    if (typeof name !== "string" || name.length < 1 || name.length > 80) return invalid("owner_name must be 1 to 80 characters.");
    if (input.currency !== undefined && input.currency !== "MYR") return invalid("currency must be MYR.");
    const clientId = input.id ?? null;
    if (clientId !== null && !isUuid(clientId)) return invalid("id must be a UUID.");
    const payload = JSON.stringify(["account", name]);
    if (clientId !== null) {
      const repeated = replay<Schemas["Account"]>(clientId, payload);
      if (repeated) return repeated;
    }
    const at = tick();
    const row: AccountRow = { id: clientId ?? crypto.randomUUID(), ownerName: name, balanceSen: 0n, createdAt: at, updatedAt: at };
    primary.accounts.set(row.id, row);
    const body = toAccount(row);
    if (clientId !== null) idempotency.set(clientId, { payload, body });
    syncReplica();
    return { ok: true, status: 201, body };
  };

  return {
    transfer,
    topup,
    createAccount,
    /** replica-lag (Task 2): writes stop reaching the replica until it resumes. */
    setReplicaPaused: (paused: boolean): void => {
      replicaPaused = paused;
      syncReplica();
    },
    getAccount: (id: string, view: View): Schemas["Account"] | undefined => {
      const row = stateFor(view).accounts.get(id);
      return row ? toAccount(row) : undefined;
    },
    getTransaction: (id: string, view: View): Schemas["Transaction"] | undefined => {
      const state = stateFor(view);
      const row = state.transactions.find((candidate) => candidate.id === id);
      return row ? toTransaction(row, state) : undefined;
    },
    listAccounts: (limit: number, cursor: string | null): DbResult<Schemas["AccountSummaryPage"]> => {
      const rows = [...replica.accounts.values()].map((row): Schemas["AccountSummary"] => ({ id: row.id, owner_name: row.ownerName, currency: "MYR" }));
      const page = paginate(rows, limit, cursor);
      return page ? { ok: true, status: 200, body: page } : invalid("Bad cursor.");
    },
    history: (accountId: string, direction: "in" | "out" | null, limit: number, cursor: string | null): DbResult<Schemas["HistoryPage"]> => {
      if (!replica.accounts.has(accountId)) return notFound("ACCOUNT_NOT_FOUND", "Account not found.");
      const rows = newestFirst(involving(replica, accountId))
        .map((row) => historyRow(row, accountId, replica))
        .filter((row) => direction === null || (direction === "out" ? row.direction === "sent" : row.direction !== "sent"));
      const page = paginate(rows, limit, cursor);
      return page ? { ok: true, status: 200, body: page } : invalid("Bad cursor.");
    },
    summary: (accountId: string, month: string): DbResult<Schemas["MonthSummary"]> => {
      if (!replica.accounts.has(accountId)) return notFound("ACCOUNT_NOT_FOUND", "Account not found.");
      let inSen = 0n;
      let outSen = 0n;
      for (const row of involving(replica, accountId)) {
        if (klMonth.format(new Date(row.createdAt)) !== month) continue;
        if (row.fromAccountId === accountId) outSen += row.amountSen;
        else inSen += row.amountSen;
      }
      return { ok: true, status: 200, body: { account_id: accountId, month, money_in: senToWire(inSen), money_out: senToWire(outSen), time_zone: TIME_ZONE } };
    },
    recipients: (accountId: string, limit: number): DbResult<Schemas["RecipientList"]> => {
      if (!replica.accounts.has(accountId)) return notFound("ACCOUNT_NOT_FOUND", "Account not found.");
      const seen = new Map<string, Schemas["Recipient"]>();
      for (const row of newestFirst(replica.transactions)) {
        if (row.kind !== "transfer" || row.fromAccountId !== accountId || seen.has(row.toAccountId)) continue;
        seen.set(row.toAccountId, { account_id: row.toAccountId, owner_name: replica.accounts.get(row.toAccountId)?.ownerName ?? "", last_sent_at: row.createdAt });
      }
      return { ok: true, status: 200, body: { items: [...seen.values()].slice(0, limit) } };
    },
    exportCsv: (accountId: string, from: string, to: string): DbResult<string> => {
      if (!DATE.test(from) || !DATE.test(to)) return invalid("from and to must be dates (YYYY-MM-DD).");
      if (!replica.accounts.has(accountId)) return notFound("ACCOUNT_NOT_FOUND", "Account not found.");
      const lines = newestFirst(involving(replica, accountId))
        .filter((row) => {
          const day = klDate.format(new Date(row.createdAt));
          return day >= from && day <= to;
        })
        .map((row) => historyRow(row, accountId, replica))
        .map((row) => [row.id, row.created_at, row.direction, row.counterparty_id ?? "", row.counterparty_name ?? "", row.amount, row.reference ?? ""].join(","));
      return { ok: true, status: 200, body: ["id,created_at,direction,counterparty_id,counterparty_name,amount,reference", ...lines].join("\n") };
    },
    notifications: (accountId: string, limit: number, cursor: string | null): DbResult<Schemas["NotificationPage"]> => {
      const rows = newestFirst(notificationRows.filter((row) => row.accountId === accountId)).map(
        (row): Schemas["Notification"] => ({
          id: row.id,
          account_id: row.accountId,
          transaction_id: row.transactionId,
          message: row.message,
          amount: senToWire(row.amountSen),
          read: row.read,
          created_at: row.createdAt,
        }),
      );
      const page = paginate(rows, limit, cursor);
      if (!page) return invalid("Bad cursor.");
      return { ok: true, status: 200, body: { ...page, unread_count: rows.filter((row) => !row.read).length } };
    },
    markRead: (accountId: string, upToId: string): DbResult<Schemas["MarkReadResult"]> => {
      const target = notificationRows.find((row) => row.id === upToId && row.accountId === accountId);
      if (!target) return invalid("up_to_id is not a notification of this account.");
      for (const row of notificationRows) {
        if (row.accountId === accountId && row.createdAt <= target.createdAt) row.read = true;
      }
      const unread = notificationRows.filter((row) => row.accountId === accountId && !row.read).length;
      return { ok: true, status: 200, body: { account_id: accountId, unread_count: unread } };
    },
  };
};

export type MockDb = ReturnType<typeof createMockDb>;
```

- [ ] **Step 7: Run the database tests**

Run: `npx vitest run src/mocks/db.test.ts`
Expected: PASS, 22 tests. If "recent recipients" fails on order, check `seedTransactions`: index 1 (Mei) is newer than index 3 (Ravi), so Mei comes first.

- [ ] **Step 8: Write the test server and the failing handler tests**

Create `frontend/src/test/server.ts`:

```ts
import { setupServer } from "msw/node";
import { createApiClient, type ApiClient } from "../lib/api";

/** One MSW server for the whole test run; each test installs its own handlers. */
export const server = setupServer();

/** Every request the app made, as "METHOD /path?query", for the read-freeze tests. */
export const requestLog: string[] = [];
server.events.on("request:start", ({ request }) => {
  const url = new URL(request.url);
  requestLog.push(`${request.method} ${url.pathname}${url.search}`);
});
export const resetRequestLog = (): void => {
  requestLog.length = 0;
};

/**
 * Node's fetch needs an absolute URL, and MSW patches globalThis.fetch after this module
 * loads, so the client looks fetch up on every call.
 */
export const testApiClient = (timeoutMs = 200): ApiClient =>
  createApiClient({ baseUrl: "http://localhost", timeoutMs, fetch: (request) => globalThis.fetch(request) });
```

Replace `frontend/src/test/setup.ts` with:

```ts
import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";
import { afterAll, afterEach, beforeAll } from "vitest";
import { resetRequestLog, server } from "./server";

// An unexpected request fails the test: nothing may reach the network, and the read-freeze
// tests depend on knowing every request.
beforeAll(() => server.listen({ onUnhandledRequest: "error" }));
afterEach(() => {
  cleanup();
  server.resetHandlers();
  resetRequestLog();
  if (typeof window !== "undefined") {
    window.localStorage.clear();
    window.sessionStorage.clear();
  }
});
afterAll(() => server.close());

// Test-only stand-ins for browser APIs jsdom 30 does not implement (CC-031).
if (typeof window !== "undefined") {
  if (typeof window.matchMedia !== "function") {
    window.matchMedia = (query: string): MediaQueryList => ({
      matches: false,
      media: query,
      onchange: null,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
      addListener: () => undefined,
      removeListener: () => undefined,
      dispatchEvent: () => false,
    });
  }
  const dialogProto = window.HTMLDialogElement.prototype;
  if (typeof dialogProto.showModal !== "function") {
    dialogProto.showModal = function showModal(this: HTMLDialogElement) {
      this.setAttribute("open", "");
    };
    dialogProto.close = function close(this: HTMLDialogElement, returnValue?: string) {
      if (returnValue !== undefined) this.returnValue = returnValue;
      this.removeAttribute("open");
      // Browsers queue the close event as a task, so dispatch it later, like they do.
      setTimeout(() => this.dispatchEvent(new Event("close")), 0);
    };
  }
}
```

Create `frontend/src/mocks/handlers.test.ts` (default jsdom environment, the one the screens run in):

```ts
import { expect, test } from "vitest";
import { server, testApiClient } from "../test/server";
import { createMockDb } from "./db";
import { FIXTURE_IDS } from "./fixtures";
import { createHandlers } from "./handlers";

const install = () => {
  const db = createMockDb();
  server.use(...createHandlers(db));
  return db;
};

test("Q2 returns the replica account through the typed client", async () => {
  install();
  const { data, response } = await testApiClient().GET("/api/query/accounts/{account_id}", { params: { path: { account_id: FIXTURE_IDS.aisyah } } });
  expect(response.status).toBe(200);
  expect(data?.balance).toBe("1250.0000");
});

test("T1 returns 201, then 200 for the same ID and payload", async () => {
  install();
  const body = { id: "7f1c2b3a-4d5e-4f60-8a71-b2c3d4e5f607", from_account_id: FIXTURE_IDS.aisyah, to_account_id: FIXTURE_IDS.daniel, amount: "50.00" };
  const client = testApiClient();
  expect((await client.POST("/api/transfers", { body })).response.status).toBe(201);
  const repeat = await client.POST("/api/transfers", { body });
  expect(repeat.response.status).toBe(200);
  expect(repeat.data?.id).toBe(body.id);
});

test("errors use the envelope", async () => {
  install();
  const { error, response } = await testApiClient().GET("/api/transactions/{transaction_id}", {
    params: { path: { transaction_id: "0f0e0d0c-0b0a-4908-8706-050403020100" } },
  });
  expect(response.status).toBe(404);
  expect(error?.error.code).toBe("TRANSACTION_NOT_FOUND");
});

test("Q3 honours the direction filter", async () => {
  install();
  const { data } = await testApiClient().GET("/api/query/accounts/{account_id}/transactions", {
    params: { path: { account_id: FIXTURE_IDS.aisyah }, query: { direction: "out", limit: 100 } },
  });
  expect(data?.items.every((row) => row.direction === "sent")).toBe(true);
});

test("L1 reports idle and S1 reports the database role", async () => {
  install();
  const client = testApiClient();
  expect((await client.GET("/api/loadgen/status")).data?.state).toBe("idle");
  const { data } = await client.GET("/api/status/{service}", { params: { path: { service: "query" } } });
  expect(data).toMatchObject({ service: "query", db_reachable: true, db_role: "replica" });
});

test("Q6 answers with CSV", async () => {
  install();
  const response = await fetch(`http://localhost/api/query/accounts/${FIXTURE_IDS.aisyah}/export.csv?from=2000-01-01&to=2100-12-31`);
  expect(response.headers.get("content-type")).toContain("text/csv");
  expect((await response.text()).split("\n")[0]).toBe("id,created_at,direction,counterparty_id,counterparty_name,amount,reference");
});
```

- [ ] **Step 9: Run them to verify they fail**

Run: `npx vitest run src/mocks/handlers.test.ts`
Expected: FAIL, "Failed to resolve import ./handlers". If the tests instead fail on `AbortSignal` or `Request` errors, MSW does not work under jsdom here. Stop and ledger a ruling before going on. The fallback is `// @vitest-environment node` on the screen tests, with a jsdom `window` created in `renderApp`.

- [ ] **Step 10: Write the handlers**

Create `frontend/src/mocks/handlers.ts`:

```ts
import { http, HttpResponse, type HttpHandler, type JsonBodyType } from "msw";
import type { components } from "../api/schema";
import type { DbResult, ErrorCode, MockDb } from "./db";

type Schemas = components["schemas"];

/** Endpoint IDs from SCREENS.md 1.1. The scenario layer (Task 2) keys on them. */
export type RouteId = "A1" | "A2" | "T1" | "T2" | "T3" | "Q1" | "Q2" | "Q3" | "Q4" | "Q5" | "Q6" | "Q7" | "N2" | "N3" | "L1" | "S1";
type Resolver = Parameters<typeof http.all>[1];
type Params = Record<string, string | readonly string[] | undefined>;

const SERVICES: readonly Schemas["ServiceName"][] = ["account", "transaction", "query", "notification"];
let requestCounter = 0;

export const errorBody = (code: ErrorCode, message: string): Schemas["ErrorEnvelope"] => {
  requestCounter += 1;
  return { error: { code, message, retryable: code === "DB_UNAVAILABLE" || code === "UPSTREAM_UNAVAILABLE", request_id: `mock-${requestCounter}` } };
};

const errorResponse = (status: number, code: ErrorCode, message: string) => HttpResponse.json(errorBody(code, message), { status });
const reply = <T extends JsonBodyType>(result: DbResult<T>) =>
  result.ok ? HttpResponse.json(result.body, { status: result.status }) : errorResponse(result.status, result.code, result.message);
const param = (params: Params, name: string): string => {
  const value = params[name];
  return typeof value === "string" ? value : "";
};
const searchParam = (request: Request, name: string): string | null => new URL(request.url).searchParams.get(name);

/** limit query parameter: absent uses the default; outside 1..max is a 422 (null here). */
const limitParam = (request: Request, fallback: number, max: number): number | null => {
  const raw = searchParam(request, "limit");
  if (raw === null) return fallback;
  const value = parseInt(raw, 10);
  return String(value) === raw && value >= 1 && value <= max ? value : null;
};

/** A body that is not JSON becomes undefined, which the database rejects as VALIDATION_ERROR. */
const readJson = async (request: Request): Promise<unknown> => {
  try {
    return await request.json();
  } catch (error) {
    console.warn("[mock] request body is not JSON", error);
    return undefined;
  }
};

export const createHandlers = (db: MockDb): HttpHandler[] => {
  // Task 2 replaces this with the scenario layer. Until then every route answers normally.
  const route = (_id: RouteId, resolver: Resolver): Resolver => resolver;
  const badLimit = () => errorResponse(422, "VALIDATION_ERROR", "limit is out of range.");

  return [
    http.post("*/api/accounts", route("A1", async ({ request }) => reply(db.createAccount(await readJson(request))))),
    http.get(
      "*/api/accounts/:accountId",
      route("A2", ({ params }) => {
        const account = db.getAccount(param(params, "accountId"), "primary");
        return account ? HttpResponse.json(account) : errorResponse(404, "ACCOUNT_NOT_FOUND", "Account not found.");
      }),
    ),
    http.post("*/api/transfers", route("T1", async ({ request }) => reply(db.transfer(await readJson(request))))),
    http.post("*/api/topups", route("T2", async ({ request }) => reply(db.topup(await readJson(request))))),
    http.get(
      "*/api/transactions/:transactionId",
      route("T3", ({ params }) => {
        const transaction = db.getTransaction(param(params, "transactionId"), "primary");
        return transaction ? HttpResponse.json(transaction) : errorResponse(404, "TRANSACTION_NOT_FOUND", "Transaction not found.");
      }),
    ),
    http.get(
      "*/api/query/accounts",
      route("Q1", ({ request }) => {
        const limit = limitParam(request, 50, 50);
        return limit === null ? badLimit() : reply(db.listAccounts(limit, searchParam(request, "cursor")));
      }),
    ),
    http.get(
      "*/api/query/accounts/:accountId",
      route("Q2", ({ params }) => {
        const account = db.getAccount(param(params, "accountId"), "replica");
        return account ? HttpResponse.json(account) : errorResponse(404, "ACCOUNT_NOT_FOUND", "Account not found.");
      }),
    ),
    http.get(
      "*/api/query/accounts/:accountId/transactions",
      route("Q3", ({ request, params }) => {
        const direction = searchParam(request, "direction");
        if (direction !== null && direction !== "in" && direction !== "out") return errorResponse(422, "VALIDATION_ERROR", "direction must be in or out.");
        const limit = limitParam(request, 20, 100);
        return limit === null ? badLimit() : reply(db.history(param(params, "accountId"), direction, limit, searchParam(request, "cursor")));
      }),
    ),
    http.get(
      "*/api/query/transactions/:transactionId",
      route("Q4", ({ params }) => {
        const transaction = db.getTransaction(param(params, "transactionId"), "replica");
        return transaction ? HttpResponse.json(transaction) : errorResponse(404, "TRANSACTION_NOT_FOUND", "Transaction not found.");
      }),
    ),
    http.get(
      "*/api/query/accounts/:accountId/summary",
      route("Q5", ({ request, params }) => reply(db.summary(param(params, "accountId"), searchParam(request, "month") ?? ""))),
    ),
    http.get(
      "*/api/query/accounts/:accountId/export.csv",
      route("Q6", ({ request, params }) => {
        const result = db.exportCsv(param(params, "accountId"), searchParam(request, "from") ?? "", searchParam(request, "to") ?? "");
        return result.ok
          ? new HttpResponse(result.body, { headers: { "content-type": "text/csv" } })
          : errorResponse(result.status, result.code, result.message);
      }),
    ),
    http.get(
      "*/api/query/accounts/:accountId/recipients",
      route("Q7", ({ request, params }) => {
        const limit = limitParam(request, 5, 20);
        return limit === null ? badLimit() : reply(db.recipients(param(params, "accountId"), limit));
      }),
    ),
    http.get(
      "*/api/notifications",
      route("N2", ({ request }) => {
        const limit = limitParam(request, 20, 100);
        return limit === null ? badLimit() : reply(db.notifications(searchParam(request, "account_id") ?? "", limit, searchParam(request, "cursor")));
      }),
    ),
    http.post(
      "*/api/notifications/read",
      route("N3", async ({ request }) => {
        const body = await readJson(request);
        if (typeof body !== "object" || body === null || !("account_id" in body) || !("up_to_id" in body)) {
          return errorResponse(422, "VALIDATION_ERROR", "account_id and up_to_id are required.");
        }
        return reply(db.markRead(String(body.account_id), String(body.up_to_id)));
      }),
    ),
    http.get(
      "*/api/loadgen/status",
      route("L1", () => HttpResponse.json<Schemas["LoadgenStatus"]>({ state: "idle", run_id: null, ends_at: null, checked_at: new Date().toISOString() })),
    ),
    http.get(
      "*/api/status/:service",
      route("S1", ({ params }) => {
        const service = SERVICES.find((name) => name === param(params, "service"));
        if (!service) return errorResponse(422, "VALIDATION_ERROR", "Unknown service.");
        return HttpResponse.json<Schemas["ServiceStatus"]>({
          service,
          db_reachable: true,
          db_role: service === "query" ? "replica" : "primary",
          latency_ms: 4 + SERVICES.indexOf(service),
          checked_at: new Date().toISOString(),
        });
      }),
    ),
  ];
};
```

- [ ] **Step 11: Run the mock tests**

Run: `npx vitest run src/mocks`
Expected: PASS, 28 tests (22 database, 6 handler).

- [ ] **Step 12: Start the worker in the browser only when mocks are on**

Create `frontend/src/mocks/browser.ts`:

```ts
import { setupWorker } from "msw/browser";
import { createMockDb } from "./db";
import { createHandlers } from "./handlers";

/** Starts MSW in the browser. Loaded only when VITE_API_MOCK is "true" (see main.tsx). */
export const startMockWorker = async (): Promise<void> => {
  const worker = setupWorker(...createHandlers(createMockDb()));
  await worker.start({ onUnhandledRequest: "bypass", serviceWorker: { url: "/mockServiceWorker.js" } });
};
```

Replace `frontend/src/main.tsx` with:

```tsx
import "@fontsource-variable/plus-jakarta-sans";
import "@fontsource-variable/jetbrains-mono";
import "./styles/index.css";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";

const rootElement = document.getElementById("root");
if (!rootElement) {
  throw new Error("index.html is missing the root element");
}

// Critical: the ternary is replaced at build time. Without the mock flag the import is
// dropped, so MSW never reaches a normal bundle (SCREENS.md 2.3).
const loadMocks = import.meta.env.VITE_API_MOCK === "true" ? () => import("./mocks/browser") : null;

const start = async (): Promise<void> => {
  if (loadMocks) {
    try {
      const { startMockWorker } = await loadMocks();
      await startMockWorker();
    } catch (error) {
      console.error("The mock API did not start, so requests go to the network.", error);
    }
  }
  createRoot(rootElement).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
};

void start();
```

- [ ] **Step 13: Write the failing config test, then add the `mock` mode**

Create `frontend/vite.config.test.ts`:

```ts
// @vitest-environment node
import type { ConfigEnv, UserConfig } from "vite";
import { expect, test } from "vitest";
import config from "./vite.config";

const resolve = (mode: string) => (config as (env: ConfigEnv) => UserConfig)({ mode, command: "serve", isSsrBuild: false, isPreview: false });

test("mode mock turns the mock flag on and the /api proxy off", () => {
  const mock = resolve("mock");
  expect(mock.define).toEqual({ "import.meta.env.VITE_API_MOCK": JSON.stringify("true") });
  expect(mock.server?.proxy).toEqual({});
});

test("development mode proxies /api and defines nothing", () => {
  const dev = resolve("development");
  expect(dev.define).toEqual({});
  expect(dev.server?.proxy).toHaveProperty("/api");
});
```

Add `"vite.config.test.ts"` to the `include` array in `frontend/tsconfig.json`. Run: `npx vitest run vite.config.test.ts`
Expected: FAIL, `define` is `undefined`.

Replace `frontend/vite.config.ts` with:

```ts
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig, loadEnv } from "vite";
import { apiProxy } from "./vite.proxy";

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "VITE_");
  // `vite --mode mock` (npm run dev:mock) turns mocks on without an .env file (CC-041).
  const mockMode = mode === "mock";
  return {
    plugins: [react(), tailwindcss()],
    define: mockMode ? { "import.meta.env.VITE_API_MOCK": JSON.stringify("true") } : {},
    server: { proxy: apiProxy(mockMode || env.VITE_API_MOCK === "true") },
  };
});
```

Run: `npx vitest run vite.config.test.ts`
Expected: PASS, 2 tests.

- [ ] **Step 14: Run the whole suite, typecheck and build**

Run: `npm test && npm run typecheck && npm run build`
Expected: every test passes (the Phase B 226 plus 30 new), typecheck is clean, and the build succeeds. Then confirm that MSW is not in the normal bundle:

```bash
grep -l "mockServiceWorker" dist/assets/*.js || echo "no msw in bundle"
```

Expected: `no msw in bundle`.

- [ ] **Step 15: Commit**

```bash
git add ../docs/dev-notes/checkpoint-c.md ../docs/dev-notes/IMPLEMENTATION_NOTES.md package.json package-lock.json tsconfig.json vite.config.ts vite.config.test.ts public/mockServiceWorker.js src/main.tsx src/mocks src/test/server.ts src/test/setup.ts
git commit -m "phase-c/1: add MSW with a typed mock database and handlers

Co-Authored-By: Claude <claude@anthropic.com>"
```

---

### Task 2: Mock scenarios and the scenario switcher (brief step 2)

**Files:**
- Create: `frontend/src/lib/storage.ts`, `frontend/src/config.ts`, `frontend/src/mocks/scenarios.ts`, `frontend/src/dev/DevToolbar.tsx`
- Modify: `frontend/src/mocks/handlers.ts` (scenario layer, L1 `running`), `frontend/src/mocks/browser.ts`
- Test: `frontend/src/lib/storage.test.ts`, `frontend/src/config.test.ts`, `frontend/src/mocks/scenarios.test.ts`, `frontend/src/dev/DevToolbar.test.tsx`
- Notes: CC-042 in `docs/dev-notes/checkpoint-c.md`

**Interfaces:**
- Consumes: `createHandlers`, `RouteId`, `errorBody` (Task 1); `MockDb.setReplicaPaused` (Task 1); `Select` from `src/components/forms/Select.tsx`.
- Produces:
  - `readStorage(area: "local" | "session", key: string): string | null` and `writeStorage(area, key, value: string | null): boolean` from `src/lib/storage.ts`. Both warn in the console and never throw.
  - `resolveFlags(env): { debug: boolean; mock: boolean }` and `flags` from `src/config.ts`.
  - `SCENARIOS` (the eight names in SCREENS.md 2.3 order), `type Scenario`, `SCENARIO_STORAGE_KEY = "vl-mock-scenario"`, `SCENARIO_DESCRIPTIONS`, `isScenario`, `readScenario(): Scenario`, `saveScenario(scenario): void` from `src/mocks/scenarios.ts`.
  - `createHandlers(db: MockDb, options?: { scenario?: () => Scenario; slowMs?: number }): HttpHandler[]` and `SLOW_MS = 4000`.
  - `DevToolbar` (no props), rendered by the shell in Task 4 when `flags.mock` is true.

- [ ] **Step 1: Log the scenario scope**

Append to `docs/dev-notes/checkpoint-c.md`:

```markdown
### CC-042 · Decision · Phase C · 2026-09-26
- **What:** How each mock scenario applies. `slow` delays every request by 4s, `timeout` never answers, and `network-error` fails at the network level. `db-unavailable` returns 503 `DB_UNAVAILABLE` on the four writes (A1, T1, T2, N3). `upstream-unavailable` returns 503 `UPSTREAM_UNAVAILABLE` on T1 only, since T2 never calls the Account Service (CC-026). `replica-lag` pauses the mock replica, so after a write every Q read returns the data from before it, with the older `updated_at`. Leaving `replica-lag` lets the replica catch up. `run-active` makes L1 return `running`. L1 is exempt from `slow`, `timeout` and `network-error`, so the run lock follows only `run-active`. The switch takes effect on the next request, with no reload.
- **Why:** SCREENS.md 2.3 names the scenarios but not which endpoints each one touches. A failing L1 already reads as idle (SCREENS.md 1.6), so exempting it changes nothing except that the read freeze does not wait 5s for L1 under `timeout`.
- **Alternatives:** Apply every scenario to every endpoint, L1 included (rejected: `timeout` would hold the whole app frozen until each L1 poll timed out).
- **Affects:** `frontend/src/mocks/handlers.ts`, `frontend/src/mocks/scenarios.ts`
- **Needs review:** No
```

- [ ] **Step 2: Write the failing storage, flag and scenario tests**

Create `frontend/src/lib/storage.test.ts`:

```ts
import { afterEach, expect, test, vi } from "vitest";
import { readStorage, writeStorage } from "./storage";

afterEach(() => vi.restoreAllMocks());

test("reads and writes both storage areas", () => {
  expect(writeStorage("local", "k", "v")).toBe(true);
  expect(readStorage("local", "k")).toBe("v");
  expect(writeStorage("session", "k", "s")).toBe(true);
  expect(readStorage("session", "k")).toBe("s");
  expect(writeStorage("session", "k", null)).toBe(true);
  expect(readStorage("session", "k")).toBeNull();
});

test("storage that throws gives null and false with a warning, never an exception", () => {
  const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
  vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
    throw new DOMException("blocked", "SecurityError");
  });
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
    throw new DOMException("full", "QuotaExceededError");
  });
  expect(readStorage("local", "k")).toBeNull();
  expect(writeStorage("session", "k", "v")).toBe(false);
  expect(warn).toHaveBeenCalledTimes(2);
});
```

Create `frontend/src/config.test.ts`:

```ts
// @vitest-environment node
import { expect, test } from "vitest";
import { resolveFlags } from "./config";

test.each([
  [{ DEV: true }, { debug: true, mock: false }],
  [{ DEV: false }, { debug: false, mock: false }],
  [{ DEV: false, VITE_DEBUG: "true" }, { debug: true, mock: false }],
  [{ DEV: false, VITE_DEBUG: "1" }, { debug: false, mock: false }],
  [{ DEV: false, VITE_API_MOCK: "true" }, { debug: false, mock: true }],
  [{ DEV: true, VITE_API_MOCK: "true" }, { debug: true, mock: true }],
])("%j resolves to %j: debug and mock are independent (SCREENS.md 2.3)", (env, expected) => {
  expect(resolveFlags(env)).toEqual(expected);
});
```

Create `frontend/src/mocks/scenarios.test.ts`:

```ts
import { http, HttpResponse } from "msw";
import { afterEach, describe, expect, test, vi } from "vitest";
import { server, testApiClient } from "../test/server";
import { createMockDb } from "./db";
import { FIXTURE_IDS } from "./fixtures";
import { createHandlers } from "./handlers";
import { readScenario, saveScenario, SCENARIO_STORAGE_KEY, SCENARIOS, type Scenario } from "./scenarios";

afterEach(() => vi.restoreAllMocks());

const accountPath = { params: { path: { account_id: FIXTURE_IDS.aisyah } } };
const transfer = (id = "7f1c2b3a-4d5e-4f60-8a71-b2c3d4e5f607") => ({
  body: { id, from_account_id: FIXTURE_IDS.aisyah, to_account_id: FIXTURE_IDS.daniel, amount: "100.00" },
});

const install = (initial: Scenario) => {
  let current = initial;
  const db = createMockDb();
  server.use(...createHandlers(db, { scenario: () => current, slowMs: 50 }));
  return { db, set: (next: Scenario) => (current = next) };
};

describe("scenario storage", () => {
  test("the eight scenarios are listed in SCREENS.md order", () => {
    expect(SCENARIOS).toEqual(["normal", "slow", "timeout", "db-unavailable", "upstream-unavailable", "network-error", "replica-lag", "run-active"]);
  });

  test("defaults to normal and remembers the choice in sessionStorage", () => {
    expect(readScenario()).toBe("normal");
    saveScenario("timeout");
    expect(window.sessionStorage.getItem(SCENARIO_STORAGE_KEY)).toBe("timeout");
    expect(readScenario()).toBe("timeout");
  });

  test("an unknown stored value falls back to normal with a warning", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    window.sessionStorage.setItem(SCENARIO_STORAGE_KEY, "chaos");
    expect(readScenario()).toBe("normal");
    expect(warn).toHaveBeenCalled();
  });
});

describe("scenario behaviour", () => {
  test("slow delays the answer but still answers", async () => {
    install("slow");
    const started = performance.now();
    const { response } = await testApiClient(1000).GET("/api/query/accounts/{account_id}", accountPath);
    expect(response.status).toBe(200);
    expect(performance.now() - started).toBeGreaterThanOrEqual(45);
  });

  test("timeout never answers, so the client's own timeout fires", async () => {
    install("timeout");
    await expect(testApiClient(100).GET("/api/query/accounts/{account_id}", accountPath)).rejects.toMatchObject({ name: "TimeoutError" });
  });

  test("network-error fails without an HTTP response", async () => {
    install("network-error");
    await expect(testApiClient().POST("/api/transfers", transfer())).rejects.toBeInstanceOf(TypeError);
  });

  test.each(["timeout", "network-error", "slow"] as const)("L1 is exempt from %s", async (scenario) => {
    install(scenario);
    const { data } = await testApiClient(100).GET("/api/loadgen/status");
    expect(data?.state).toBe("idle");
  });

  test("db-unavailable fails writes with 503 DB_UNAVAILABLE and leaves reads alone", async () => {
    const { db } = install("db-unavailable");
    const client = testApiClient();
    const write = await client.POST("/api/transfers", transfer());
    expect(write.response.status).toBe(503);
    expect(write.error?.error.code).toBe("DB_UNAVAILABLE");
    expect((await client.GET("/api/query/accounts/{account_id}", accountPath)).response.status).toBe(200);
    expect(db.getAccount(FIXTURE_IDS.aisyah, "primary")?.balance).toBe("1250.0000");
  });

  test("upstream-unavailable fails transfers only", async () => {
    install("upstream-unavailable");
    const client = testApiClient();
    expect((await client.POST("/api/transfers", transfer())).error?.error.code).toBe("UPSTREAM_UNAVAILABLE");
    const topup = await client.POST("/api/topups", { body: { id: "8a2b3c4d-5e6f-4a70-9b81-c2d3e4f50617", account_id: FIXTURE_IDS.aisyah, amount: "10.00" } });
    expect(topup.response.status).toBe(201);
  });

  test("replica-lag serves the pre-write balance with an older updated_at, then catches up", async () => {
    const { set } = install("replica-lag");
    const client = testApiClient();
    const before = (await client.GET("/api/query/accounts/{account_id}", accountPath)).data;
    const write = await client.POST("/api/transfers", transfer());
    const lagging = (await client.GET("/api/query/accounts/{account_id}", accountPath)).data;
    expect(lagging?.balance).toBe("1250.0000");
    expect(lagging?.updated_at).toBe(before?.updated_at);
    expect((lagging?.updated_at ?? "") < (write.data?.updated_at ?? "")).toBe(true);
    set("normal");
    expect((await client.GET("/api/query/accounts/{account_id}", accountPath)).data?.balance).toBe("1150.0000");
  });

  test("run-active makes L1 report running with a run ID and end time", async () => {
    install("run-active");
    const { data } = await testApiClient().GET("/api/loadgen/status");
    expect(data).toMatchObject({ state: "running", run_id: expect.any(String), ends_at: expect.any(String) });
  });

  test("a test can still override a single route", async () => {
    install("normal");
    server.use(http.get("*/api/loadgen/status", () => HttpResponse.json({ nope: true }, { status: 500 })));
    expect((await testApiClient().GET("/api/loadgen/status")).response.status).toBe(500);
  });
});
```

- [ ] **Step 3: Run them to verify they fail**

Run: `npx vitest run src/lib/storage.test.ts src/config.test.ts src/mocks/scenarios.test.ts`
Expected: FAIL, "Failed to resolve import ./storage" (and `./config`, `./scenarios`).

- [ ] **Step 4: Write the storage helper, flags and scenario list**

Create `frontend/src/lib/storage.ts`:

```ts
export type StorageArea = "local" | "session";

const areaOf = (area: StorageArea): Storage => (area === "local" ? window.localStorage : window.sessionStorage);

/** Storage can throw (private mode, blocked site data). Failures warn and read as "nothing saved". */
export const readStorage = (area: StorageArea, key: string): string | null => {
  try {
    return areaOf(area).getItem(key);
  } catch (error) {
    console.warn(`Storage: could not read "${key}"`, error);
    return null;
  }
};

/** Writes, or removes when value is null. Returns false, with a warning, when storage refuses. */
export const writeStorage = (area: StorageArea, key: string, value: string | null): boolean => {
  try {
    if (value === null) areaOf(area).removeItem(key);
    else areaOf(area).setItem(key, value);
    return true;
  } catch (error) {
    console.warn(`Storage: could not write "${key}"`, error);
    return false;
  }
};
```

Create `frontend/src/config.ts`:

```ts
export type Flags = { debug: boolean; mock: boolean };
export type FlagEnv = { DEV: boolean; VITE_DEBUG?: string; VITE_API_MOCK?: string };

/**
 * SCREENS.md 2.3: debug detail and the mock API are separate flags, so dev mode against the
 * real stack still shows debug detail without mocks.
 */
export const resolveFlags = (env: FlagEnv): Flags => ({
  debug: env.DEV || env.VITE_DEBUG === "true",
  mock: env.VITE_API_MOCK === "true",
});

export const flags: Flags = resolveFlags(import.meta.env);
```

Create `frontend/src/mocks/scenarios.ts`:

```ts
import { readStorage, writeStorage } from "../lib/storage";

/** SCREENS.md 2.3, in the same order. */
export const SCENARIOS = ["normal", "slow", "timeout", "db-unavailable", "upstream-unavailable", "network-error", "replica-lag", "run-active"] as const;
export type Scenario = (typeof SCENARIOS)[number];

export const SCENARIO_STORAGE_KEY = "vl-mock-scenario";

export const SCENARIO_DESCRIPTIONS: Record<Scenario, string> = {
  normal: "Correct responses.",
  slow: "Every request waits 4 seconds, still under the timeout.",
  timeout: "Requests never answer, so the 5 second timeout fires.",
  "db-unavailable": "Writes return 503 DB_UNAVAILABLE.",
  "upstream-unavailable": "Transfers return 503 UPSTREAM_UNAVAILABLE.",
  "network-error": "Requests fail with a network error.",
  "replica-lag": "Reads return data from before the latest write.",
  "run-active": "The Load Generator reports a run in progress.",
};

export const isScenario = (value: unknown): value is Scenario => typeof value === "string" && (SCENARIOS as readonly string[]).includes(value);

/** The saved scenario, read on every mock request so a switch applies without a reload. */
export const readScenario = (): Scenario => {
  const saved = readStorage("session", SCENARIO_STORAGE_KEY);
  if (saved === null) return "normal";
  if (isScenario(saved)) return saved;
  console.warn(`Unknown mock scenario "${saved}", using normal`);
  return "normal";
};

export const saveScenario = (scenario: Scenario): void => {
  writeStorage("session", SCENARIO_STORAGE_KEY, scenario);
};
```

- [ ] **Step 5: Add the scenario layer to the handlers**

In `frontend/src/mocks/handlers.ts`, change the imports at the top to:

```ts
import { delay, http, HttpResponse, type HttpHandler, type JsonBodyType } from "msw";
import type { components } from "../api/schema";
import type { DbResult, ErrorCode, MockDb } from "./db";
import type { Scenario } from "./scenarios";
```

Add these declarations below `const SERVICES = ...`:

```ts
/** The slow scenario's delay: 4s, under the 5s UI timeout (SCREENS.md 2.3). */
export const SLOW_MS = 4000;
const WRITES: ReadonlySet<RouteId> = new Set<RouteId>(["A1", "T1", "T2", "N3"]);
const RUN_MS = 10 * 60_000;

export type HandlerOptions = { scenario?: () => Scenario; slowMs?: number };
```

Replace the start of `createHandlers` (its signature and the `route` placeholder) with:

```ts
export const createHandlers = (db: MockDb, { scenario = () => "normal", slowMs = SLOW_MS }: HandlerOptions = {}): HttpHandler[] => {
  /** Scenario layer (CC-042). Runs before every resolver; L1 is exempt from the failure scenarios. */
  const route =
    (id: RouteId, resolver: Resolver): Resolver =>
    async (info) => {
      const current = scenario();
      db.setReplicaPaused(current === "replica-lag");
      if (id !== "L1") {
        if (current === "slow") await delay(slowMs);
        if (current === "timeout") await delay("infinite");
        if (current === "network-error") return HttpResponse.error();
        if (current === "db-unavailable" && WRITES.has(id)) return errorResponse(503, "DB_UNAVAILABLE", "The database is unavailable.");
        if (current === "upstream-unavailable" && id === "T1") return errorResponse(503, "UPSTREAM_UNAVAILABLE", "The account check could not run.");
      }
      return resolver(info);
    };
  const badLimit = () => errorResponse(422, "VALIDATION_ERROR", "limit is out of range.");
```

Replace the L1 handler with:

```ts
    http.get(
      "*/api/loadgen/status",
      route("L1", () => {
        const now = Date.now();
        const running = scenario() === "run-active";
        return HttpResponse.json<Schemas["LoadgenStatus"]>({
          state: running ? "running" : "idle",
          run_id: running ? "run-mock-001" : null,
          ends_at: running ? new Date(now + RUN_MS).toISOString() : null,
          checked_at: new Date(now).toISOString(),
        });
      }),
    ),
```

Replace `frontend/src/mocks/browser.ts` with:

```ts
import { setupWorker } from "msw/browser";
import { createMockDb } from "./db";
import { createHandlers } from "./handlers";
import { readScenario } from "./scenarios";

/** Starts MSW in the browser. Loaded only when VITE_API_MOCK is "true" (see main.tsx). */
export const startMockWorker = async (): Promise<void> => {
  const worker = setupWorker(...createHandlers(createMockDb(), { scenario: readScenario }));
  await worker.start({ onUnhandledRequest: "bypass", serviceWorker: { url: "/mockServiceWorker.js" } });
};
```

- [ ] **Step 6: Run the tests**

Run: `npx vitest run src/lib/storage.test.ts src/config.test.ts src/mocks`
Expected: PASS: storage 2, config 6, scenarios 14 (3 storage, 11 behaviour), plus the 28 Task 1 mock tests. If "timeout never answers" hangs until the Vitest test timeout, MSW is not honouring the abort signal. Replace `await delay("infinite")` with `await new Promise((resolve) => info.request.signal.addEventListener("abort", resolve))` followed by `return HttpResponse.error()`, and ledger a ruling.

- [ ] **Step 7: Write the failing toolbar test**

Create `frontend/src/dev/DevToolbar.test.tsx`:

```tsx
import { fireEvent, render, screen } from "@testing-library/react";
import { expect, test } from "vitest";
import { SCENARIO_STORAGE_KEY } from "../mocks/scenarios";
import { DevToolbar } from "./DevToolbar";

test("lists the eight scenarios and starts from the saved one", () => {
  window.sessionStorage.setItem(SCENARIO_STORAGE_KEY, "replica-lag");
  render(<DevToolbar />);
  const select = screen.getByLabelText("Mock scenario");
  expect(select).toHaveValue("replica-lag");
  expect(screen.getAllByRole("option")).toHaveLength(8);
  expect(screen.getByText("Reads return data from before the latest write.")).toBeInTheDocument();
});

test("a new choice is saved in sessionStorage and described", () => {
  render(<DevToolbar />);
  fireEvent.change(screen.getByLabelText("Mock scenario"), { target: { value: "timeout" } });
  expect(window.sessionStorage.getItem(SCENARIO_STORAGE_KEY)).toBe("timeout");
  expect(screen.getByText("Requests never answer, so the 5 second timeout fires.")).toBeInTheDocument();
});
```

Run: `npx vitest run src/dev/DevToolbar.test.tsx`
Expected: FAIL, "Failed to resolve import ./DevToolbar".

- [ ] **Step 8: Write the toolbar**

Create `frontend/src/dev/DevToolbar.tsx`:

```tsx
import { useId, useState } from "react";
import { Select } from "../components/forms/Select";
import { isScenario, readScenario, saveScenario, SCENARIO_DESCRIPTIONS, SCENARIOS, type Scenario } from "../mocks/scenarios";

/**
 * Mock scenario switcher (SCREENS.md 2.3). Shown only when the mock API is on. The handlers
 * read the saved scenario on every request, so a switch applies without a reload.
 */
export const DevToolbar = () => {
  const [scenario, setScenario] = useState<Scenario>(readScenario);
  const selectId = useId();
  const onChange = (value: string) => {
    if (!isScenario(value)) {
      console.warn(`DevToolbar: ignoring unknown scenario "${value}"`);
      return;
    }
    setScenario(value);
    saveScenario(value);
  };
  return (
    <aside aria-label="Developer tools" className="border-t border-border bg-muted">
      <div className="mx-auto flex max-w-table flex-wrap items-center gap-sm px-md py-sm">
        <label htmlFor={selectId} className="text-label-md text-fg">
          Mock scenario
        </label>
        <Select id={selectId} value={scenario} onChange={(event) => onChange(event.target.value)}>
          {SCENARIOS.map((name) => (
            <option key={name} value={name}>
              {name}
            </option>
          ))}
        </Select>
        <p className="text-body-sm text-fg-muted">{SCENARIO_DESCRIPTIONS[scenario]}</p>
      </div>
    </aside>
  );
};
```

- [ ] **Step 9: Run the suite and typecheck**

Run: `npm test && npm run typecheck`
Expected: all tests pass, typecheck clean.

- [ ] **Step 10: Commit**

```bash
git add ../docs/dev-notes/checkpoint-c.md src/lib/storage.ts src/lib/storage.test.ts src/config.ts src/config.test.ts src/mocks src/dev/DevToolbar.tsx src/dev/DevToolbar.test.tsx
git commit -m "phase-c/2: add the eight mock scenarios and the scenario switcher

Co-Authored-By: Claude <claude@anthropic.com>"
```

---

### Task 3: Debug detail and request logging (brief step 3)

**Files:**
- Modify: `frontend/src/lib/api.ts` (`logRequest`, called from `runRequest`), `frontend/vitest.config.ts` (quiet the request log)
- Create: `frontend/src/components/failover/DebugDetails.tsx`
- Test: `frontend/src/lib/api.test.ts` (add), `frontend/src/components/failover/DebugDetails.test.tsx`

**Interfaces:**
- Consumes: `flags.debug` (Task 2); `RequestDebug`, `ErrorKind`, `runRequest` from `src/lib/api.ts`; `Button`, `useToast`.
- Produces:
  - `logRequest(debug: RequestDebug, enabled?: boolean): void`. It writes one `console.groupCollapsed` per request whose label starts with `[api]`, and does nothing unless debug is on.
  - `DebugDetails({ debug: RequestDebug; enabled?: boolean })`, a `<details>` block with the 7 fields of SCREENS.md 2.3 and "Copy as JSON". It renders nothing when debug is off. Task 7 places it under failed, unknown and rejected outcomes.

- [ ] **Step 1: Write the failing logging tests**

Add to the end of `frontend/src/lib/api.test.ts` (it runs in the node environment; also add `vi` to its `vitest` import):

```ts
describe("request log (SCREENS.md 2.3)", () => {
  const debug = {
    method: "POST",
    path: "/api/transfers",
    status: null,
    kind: "timeout" as const,
    code: null,
    requestId: null,
    transactionId: "7f1c2b3a-4d5e-4f60-8a71-b2c3d4e5f607",
    elapsedMs: 5001,
    startedAtUtc: "2026-09-26T10:00:00.000Z",
  };

  test("debug mode logs one collapsed group per request", () => {
    const group = vi.spyOn(console, "groupCollapsed").mockImplementation(() => undefined);
    const log = vi.spyOn(console, "log").mockImplementation(() => undefined);
    const end = vi.spyOn(console, "groupEnd").mockImplementation(() => undefined);
    logRequest(debug, true);
    expect(group).toHaveBeenCalledWith("[api] POST /api/transfers no response (5001 ms)");
    expect(log).toHaveBeenCalledWith("[api]", debug);
    expect(end).toHaveBeenCalledOnce();
  });

  test("nothing is logged when debug is off", () => {
    const group = vi.spyOn(console, "groupCollapsed").mockImplementation(() => undefined);
    logRequest(debug, false);
    expect(group).not.toHaveBeenCalled();
  });

  test("runRequest logs the request it ran", async () => {
    const group = vi.spyOn(console, "groupCollapsed").mockImplementation(() => undefined);
    vi.spyOn(console, "log").mockImplementation(() => undefined);
    vi.spyOn(console, "groupEnd").mockImplementation(() => undefined);
    await runRequest({ method: "GET", path: "/api/loadgen/status" }, async () => ({ data: {}, response: new Response(null, { status: 200 }) }));
    expect(group).toHaveBeenCalledWith(expect.stringMatching(/^\[api\] GET \/api\/loadgen\/status 200 \(\d+ ms\)$/));
  });
});
```

Add `logRequest` to the import from `./api` at the top of the file.

- [ ] **Step 2: Run them to verify they fail**

Run: `npx vitest run src/lib/api.test.ts`
Expected: FAIL, "logRequest is not a function" (or a missing export error).

- [ ] **Step 3: Add `logRequest` and call it from `runRequest`**

In `frontend/src/lib/api.ts`, add `import { flags } from "../config";` to the imports, and add above `runRequest`:

```ts
/** SCREENS.md 2.3: every request is logged with console.groupCollapsed in debug mode. */
export const logRequest = (debug: RequestDebug, enabled: boolean = flags.debug): void => {
  if (!enabled) return;
  console.groupCollapsed(`[api] ${debug.method} ${debug.path} ${debug.status ?? "no response"} (${debug.elapsedMs} ms)`);
  console.log("[api]", debug);
  console.groupEnd();
};
```

In `runRequest`, just before its `return`, add:

```ts
  logRequest(debug);
```

In `frontend/vitest.config.ts`, add this to the `test` block, so debug-mode request logs do not flood test output:

```ts
    // Request logs (SCREENS.md 2.3) are on in dev builds; keep them out of test output.
    onConsoleLog: (log) => (log.startsWith("[api]") ? false : undefined),
```

- [ ] **Step 4: Run the tests**

Run: `npx vitest run src/lib/api.test.ts`
Expected: PASS (the Phase B API tests plus 3 new).

- [ ] **Step 5: Write the failing DebugDetails tests**

Create `frontend/src/components/failover/DebugDetails.test.tsx`:

```tsx
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import type { RequestDebug } from "../../lib/api";
import { ToastProvider } from "../feedback/Toast";
import { DebugDetails } from "./DebugDetails";

const debug: RequestDebug = {
  method: "POST",
  path: "/api/transfers",
  status: 503,
  kind: "envelope",
  code: "DB_UNAVAILABLE",
  requestId: "req-42",
  transactionId: "7f1c2b3a-4d5e-4f60-8a71-b2c3d4e5f607",
  elapsedMs: 118,
  startedAtUtc: "2026-09-26T10:00:00.000Z",
};

const renderDetails = (props: { debug: RequestDebug; enabled?: boolean }) =>
  render(
    <ToastProvider>
      <DebugDetails {...props} />
    </ToastProvider>,
  );

test("shows the seven debug fields of SCREENS.md 2.3 in a details element", () => {
  renderDetails({ debug, enabled: true });
  const block = screen.getByText("Debug detail").closest("details");
  expect(block).not.toBeNull();
  const scope = within(block as HTMLElement);
  expect(scope.getByText("POST /api/transfers")).toBeInTheDocument();
  expect(scope.getByText("503")).toBeInTheDocument();
  expect(scope.getByText("envelope code DB_UNAVAILABLE")).toBeInTheDocument();
  expect(scope.getByText("req-42")).toBeInTheDocument();
  expect(scope.getByText(debug.transactionId ?? "")).toBeInTheDocument();
  expect(scope.getByText("118 ms")).toBeInTheDocument();
  expect(scope.getByText("2026-09-26T10:00:00.000Z")).toBeInTheDocument();
});

test("no response and missing fields read as words, not blanks", () => {
  renderDetails({ debug: { ...debug, status: null, kind: "timeout", code: null, requestId: null }, enabled: true });
  expect(screen.getByText("No response")).toBeInTheDocument();
  expect(screen.getByText("timeout")).toBeInTheDocument();
  expect(screen.getByText("None")).toBeInTheDocument();
});

test("renders nothing when debug detail is off (prod builds)", () => {
  renderDetails({ debug, enabled: false });
  expect(screen.queryByText("Debug detail")).not.toBeInTheDocument();
});

test("Copy as JSON copies every field", async () => {
  const writeText = vi.fn().mockResolvedValue(undefined);
  Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
  renderDetails({ debug, enabled: true });
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Copy as JSON" }));
  });
  expect(JSON.parse(writeText.mock.calls[0]?.[0] as string)).toEqual(debug);
});

test("a failed copy says so instead of failing silently", async () => {
  Object.defineProperty(navigator, "clipboard", { value: { writeText: vi.fn().mockRejectedValue(new Error("denied")) }, configurable: true });
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  renderDetails({ debug, enabled: true });
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Copy as JSON" }));
  });
  expect(screen.getByRole("alert")).toHaveTextContent("Copy failed. Select the text and copy it.");
});
```

Run: `npx vitest run src/components/failover/DebugDetails.test.tsx`
Expected: FAIL, "Failed to resolve import ./DebugDetails".

- [ ] **Step 6: Write DebugDetails**

Create `frontend/src/components/failover/DebugDetails.tsx`:

```tsx
import { useState } from "react";
import { flags } from "../../config";
import type { ErrorKind, RequestDebug } from "../../lib/api";
import { Button } from "../actions/Button";
import { useToast } from "../feedback/Toast";

const KIND_LABEL: Record<Exclude<ErrorKind, "envelope">, string> = {
  timeout: "timeout",
  network: "network",
  unparseable: "unparseable body",
};

const kindLabel = ({ kind, code }: RequestDebug): string => {
  if (kind === null) return "None";
  return kind === "envelope" ? `envelope code ${code ?? "unknown"}` : KIND_LABEL[kind];
};

/**
 * Debug block under failed, unknown and rejected outcomes (SCREENS.md 2.3). Debug builds only:
 * prod shows just the user-facing text and the transaction ID.
 */
export const DebugDetails = ({ debug, enabled = flags.debug }: { debug: RequestDebug; enabled?: boolean }) => {
  const toast = useToast();
  const [copyFailed, setCopyFailed] = useState(false);
  if (!enabled) return null;

  const rows: Array<[string, string]> = [
    ["Request", `${debug.method} ${debug.path}`],
    ["HTTP status", debug.status === null ? "No response" : String(debug.status)],
    ["Error kind", kindLabel(debug)],
    ["Request ID", debug.requestId ?? "None"],
    ["Transaction ID", debug.transactionId ?? "None"],
    ["Elapsed", `${debug.elapsedMs} ms`],
    ["Started (UTC)", debug.startedAtUtc],
  ];

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(JSON.stringify(debug, null, 2));
      setCopyFailed(false);
      toast.show("Debug detail copied");
    } catch (error) {
      console.error("Copying debug detail failed", error);
      setCopyFailed(true);
    }
  };

  return (
    <details className="rounded-lg border border-border bg-surface p-md">
      <summary className="cursor-pointer text-label-md text-fg">Debug detail</summary>
      <dl className="mt-sm grid grid-cols-[auto_1fr] gap-x-md gap-y-xs text-body-sm">
        {rows.map(([label, value]) => (
          <div key={label} className="contents">
            <dt className="text-fg-muted">{label}</dt>
            <dd className="font-mono text-mono-sm break-all text-fg">{value}</dd>
          </div>
        ))}
      </dl>
      <div className="mt-sm flex flex-wrap items-center gap-sm">
        <Button variant="secondary" size="sm" onClick={() => void copy()}>
          Copy as JSON
        </Button>
        {copyFailed ? (
          <span role="alert" className="text-body-sm text-danger-fg">
            Copy failed. Select the text and copy it.
          </span>
        ) : null}
      </div>
    </details>
  );
};
```

- [ ] **Step 7: Run the suite and typecheck**

Run: `npm test && npm run typecheck`
Expected: all tests pass (5 new DebugDetails tests), typecheck clean. The test output shows no `[api]` lines.

- [ ] **Step 8: Commit**

```bash
git add src/lib/api.ts src/lib/api.test.ts vitest.config.ts src/components/failover/DebugDetails.tsx src/components/failover/DebugDetails.test.tsx
git commit -m "phase-c/3: add the debug detail block and debug-mode request logging

Co-Authored-By: Claude <claude@anthropic.com>"
```

---

### Task 4: Shell, providers and the route error boundary (brief step 4)

Before starting this task, load `frontend-design:frontend-design` and `ui-ux-pro-max:ui-ux-pro-max` (Global Constraints). DESIGN.md wins over either skill.

**Files:**
- Modify: `frontend/src/lib/ids.ts` (`isUuid`), `frontend/src/lib/queryClient.ts` (cache hooks), `frontend/src/App.tsx`, `frontend/src/routes.tsx`, `frontend/src/routes.test.tsx`
- Create: `frontend/src/lib/reads.ts`
- Create: `frontend/src/app/ApiContext.tsx`, `AppConfig.tsx`, `connection.ts`, `queries.ts`, `useWalletQuery.ts`, `activeAccount.tsx`, `RequireAccount.tsx`, `MainNav.tsx`, `AccountSwitcher.tsx`, `NotificationBell.tsx`, `RouteError.tsx`, `Shell.tsx`, `AppProviders.tsx`
- Create: `frontend/src/pages/NotFoundPage.tsx`, `frontend/src/pages/OpenAccountPage.tsx` (the redirect note only; Task 8g adds the form)
- Create: `frontend/src/test/renderApp.tsx`
- Test: `frontend/src/lib/ids.test.ts` (add), `frontend/src/lib/reads.test.ts`, `frontend/src/lib/queryClient.test.ts` (add), `frontend/src/app/shell.test.tsx`
- Notes: CC-043 in `docs/dev-notes/checkpoint-c.md`

**Interfaces:**
- Consumes: `api`, `ApiClient`, `classify`, `isErrorEnvelope`, `logRequest`, `RequestDebug` from `src/lib/api.ts`; `readStorage`, `writeStorage` (Task 2); `flags` (Task 2); `DevToolbar` (Task 2); `createMockDb`, `createHandlers`, `FIXTURE_IDS`, `Scenario` (Tasks 1 and 2); `server`, `requestLog`, `testApiClient` (Task 1); Phase B components `AppShell`, `AccountPicker`, `Popover`, `Field`, `TextInput`, `Button`, `ThemeToggle`, `ConnectionLostBanner`, `ErrorBoundaryPage`, `PageHeader`, `InlineAlert`, `ToastProvider`.
- Produces:
  - `isUuid(value: string): boolean` (`src/lib/ids.ts`).
  - `class ReadError extends Error { debug: RequestDebug; status: number | null; kind: ErrorKind | null; code: ErrorCode | null }`, `runRead<T>(meta: { method: string; path: string }, call): Promise<T>`, `isConnectionFailure(error: unknown): boolean` (`src/lib/reads.ts`).
  - `createQueryClient(hooks?: ReadHooks)`, with `ReadHooks = { onReadError?(error, meta); onReadSuccess?(meta) }`.
  - `useApi(): ApiClient`, `ApiContext`.
  - `Intervals = { runStatusMs; unreadMs; statusMs }`, `DEFAULT_INTERVALS` (5000, 30000, 5000), `useIntervals(): Intervals`, `IntervalsContext`.
  - `createConnectionStore()`, `ConnectionContext`, `useConnectionLost(): boolean`. Queries with `meta: { tracksConnection: false }` are ignored.
  - `queryKeys` (`accounts()`, `account(id)`, `unread(accountId)`; later tasks add more), `readAccount(api, id)` (A2), `readAccounts(api)` (Q1, limit 50), `readUnreadCount(api, accountId)` (N2, limit 1, returns `number`).
  - `useWalletQuery<T>(options: WalletQueryOptions<T>): UseQueryResult<T, Error>`, with `WalletQueryOptions<T> = { queryKey; queryFn; enabled?: boolean; refetchInterval?: number; meta?: Record<string, unknown> }`.
  - `ACTIVE_ACCOUNT_KEY = "vl-active-account"`, `ActiveAccountProvider`, `useActiveAccount(): { accountId: string | null; account: Account | undefined; setAccountId(id: string | null): void }`, `useRequiredAccount(): { accountId: string; account: Account | undefined }`.
  - `RequireAccount({ children })`: redirects to `/accounts/new` with state `{ needsAccount: true }`, and keys `children` by the account ID so a switch resets page state.
  - `AppProviders({ client?, intervals?, children })`, `Shell`, `RouteError`, `NotFoundPage`, `OpenAccountPage`.
  - `renderApp(options?: RenderAppOptions)` returning Testing Library's render result plus `{ db: MockDb; router; setScenario(scenario): void; requests: string[] }`. Options: `path`, `state`, `scenario`, `activeAccountId` (default Aisyah, `null` for none), `db`, `intervals`, `timeoutMs` (default 200), `slowMs` (default 20), `overrides` (MSW handlers that take precedence).

- [ ] **Step 1: Log the shell decisions**

Append to `docs/dev-notes/checkpoint-c.md`:

```markdown
### CC-043 · Decision · Phase C · 2026-09-26
- **What:** App structure for the screens. (1) The app name in the header is "Wallet". (2) One layout route renders the shell. A pathless child route holds every page and carries the route error boundary, so an error in a page keeps the header and navigation. The shell route has its own boundary for errors in the shell itself. (3) SCREENS.md 4.9 (not found, error boundary) is built with the shell in this task, because every route needs it from the start. Step 8 covers routes 4.1 to 4.8 as `phase-c/8a` to `phase-c/8h`, one commit per route. (4) Connection-lost tracking (SCREENS.md 3) watches reads through the query cache, and L1 is excluded, since a failing L1 means "no run" rather than "wallet unreachable" (SCREENS.md 1.6). A 404 neither sets nor clears the banner. (5) A saved active account is checked with A2 on the primary. Only a 404 clears it and sends the user to `/accounts/new` with the note, so a replica that lags behind a new account cannot log the user out.
- **Why:** SCREENS.md 3 and 4.9 say what the shell shows but not how routes nest. SCREENS.md 1.8 does not say which endpoint confirms that the saved account still exists.
- **Alternatives:** Check the saved account with Q2 (rejected: a new account can be missing from a lagging replica).
- **Affects:** `frontend/src/routes.tsx`, `frontend/src/app/*`
- **Needs review:** No
```

- [ ] **Step 2: Write the failing library tests**

Add to `frontend/src/lib/ids.test.ts` (import `isUuid` alongside `middleTruncate`):

```ts
test.each([
  ["4b1f0c52-6a3e-4d8b-9c21-7e5a1d9f3b60", true],
  ["4B1F0C52-6A3E-4D8B-9C21-7E5A1D9F3B60", true],
  ["4b1f0c52-6a3e-4d8b-9c21-7e5a1d9f3b6", false],
  [" 4b1f0c52-6a3e-4d8b-9c21-7e5a1d9f3b60", false],
  ["not-an-id", false],
  ["", false],
])("isUuid(%j) is %s", (value, expected) => {
  expect(isUuid(value)).toBe(expected);
});
```

Create `frontend/src/lib/reads.test.ts`:

```ts
// @vitest-environment node
import { describe, expect, test } from "vitest";
import { isConnectionFailure, ReadError, runRead } from "./reads";

const envelope = (code: string) => ({ error: { code, message: "m", retryable: false, request_id: "req-7" } });
const meta = { method: "GET", path: "/api/query/accounts/x" };

describe("runRead", () => {
  test("returns the data of a 2xx response", async () => {
    await expect(runRead(meta, async () => ({ data: { ok: 1 }, response: new Response(null, { status: 200 }) }))).resolves.toEqual({ ok: 1 });
  });

  test("an error envelope becomes a ReadError with status, code and request_id", async () => {
    const failure = runRead(meta, async () => ({ error: envelope("ACCOUNT_NOT_FOUND"), response: new Response(null, { status: 404 }) }));
    await expect(failure).rejects.toBeInstanceOf(ReadError);
    await expect(failure).rejects.toMatchObject({ status: 404, kind: "envelope", code: "ACCOUNT_NOT_FOUND", debug: { requestId: "req-7" } });
  });

  test("a body without the envelope is unparseable", async () => {
    await expect(runRead(meta, async () => ({ error: "Bad gateway", response: new Response(null, { status: 502 }) }))).rejects.toMatchObject({
      status: 502,
      kind: "unparseable",
    });
  });

  test.each([
    [new DOMException("t", "TimeoutError"), "timeout"],
    [new TypeError("fetch failed"), "network"],
  ])("a thrown %s has no status and kind %s", async (error, kind) => {
    await expect(runRead(meta, async () => Promise.reject(error))).rejects.toMatchObject({ status: null, kind });
  });
});

describe("isConnectionFailure (SCREENS.md 3)", () => {
  const readError = (status: number | null, kind: "timeout" | "network" | "envelope" | "unparseable") =>
    new ReadError({ method: "GET", path: "/p", status, kind, code: null, requestId: null, transactionId: null, elapsedMs: 1, startedAtUtc: "t" });

  test.each([
    [readError(null, "timeout"), true],
    [readError(null, "network"), true],
    [readError(503, "envelope"), true],
    [readError(404, "envelope"), false],
    [readError(500, "envelope"), false],
    [new Error("render bug"), false],
  ])("%s -> %s", (error, expected) => {
    expect(isConnectionFailure(error)).toBe(expected);
  });
});
```

Add to `frontend/src/lib/queryClient.test.ts`:

```ts
test("read hooks see failures and successes with the query meta", async () => {
  const seen: string[] = [];
  const client = createQueryClient({
    onReadError: (_error, meta) => seen.push(`error:${String(meta?.tag)}`),
    onReadSuccess: (meta) => seen.push(`ok:${String(meta?.tag)}`),
  });
  await client.fetchQuery({ queryKey: ["a"], queryFn: async () => 1, meta: { tag: "a" } });
  await expect(client.fetchQuery({ queryKey: ["b"], queryFn: async () => Promise.reject(new Error("x")), meta: { tag: "b" } })).rejects.toThrow("x");
  expect(seen).toEqual(["ok:a", "error:b"]);
});
```

- [ ] **Step 3: Run them to verify they fail**

Run: `npx vitest run src/lib/ids.test.ts src/lib/reads.test.ts src/lib/queryClient.test.ts`
Expected: FAIL: `isUuid` is not exported, `./reads` does not resolve, and the hooks test records nothing.

- [ ] **Step 4: Write `isUuid`, `runRead` and the cache hooks**

Add to `frontend/src/lib/ids.ts`:

```ts
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** A full UUID, as pasted. No trimming: the caller decides what to do with spaces. */
export const isUuid = (value: string): boolean => UUID.test(value);
```

Create `frontend/src/lib/reads.ts`:

```ts
import { classify, isErrorEnvelope, logRequest, type ErrorCode, type ErrorKind, type RequestDebug } from "./api";

type FetchResult<T> = { data?: T; error?: unknown; response: Response };

/** A failed read. The debug fields match SCREENS.md 2.3 so the UI can show them. */
export class ReadError extends Error {
  readonly debug: RequestDebug;
  constructor(debug: RequestDebug) {
    super(`${debug.method} ${debug.path} failed: ${debug.status ?? "no response"} (${debug.kind ?? "unknown"})`);
    this.name = "ReadError";
    this.debug = debug;
  }
  get status(): number | null {
    return this.debug.status;
  }
  get kind(): ErrorKind | null {
    return this.debug.kind;
  }
  get code(): ErrorCode | null {
    return this.debug.code;
  }
}

/** Runs one read through the shared client, logs it in debug mode and throws ReadError on failure. */
export const runRead = async <T>(meta: { method: string; path: string }, call: () => Promise<FetchResult<T>>): Promise<T> => {
  const startedAt = new Date();
  const start = performance.now();
  const debugFor = (status: number | null, kind: ErrorKind | null, code: ErrorCode | null, requestId: string | null): RequestDebug => ({
    method: meta.method,
    path: meta.path,
    status,
    kind,
    code,
    requestId,
    transactionId: null,
    elapsedMs: Math.round(performance.now() - start),
    startedAtUtc: startedAt.toISOString(),
  });

  let result: FetchResult<T>;
  try {
    result = await call();
  } catch (error) {
    const outcome = classify({ kind: "thrown", error });
    const debug = debugFor(null, outcome.state === "unknown" ? outcome.kind : "network", null, null);
    logRequest(debug);
    throw new ReadError(debug);
  }

  const { data, error, response } = result;
  if (response.ok && data !== undefined) {
    logRequest(debugFor(response.status, null, null, null));
    return data;
  }
  const envelope = isErrorEnvelope(error) ? error : null;
  const debug = debugFor(response.status, envelope ? "envelope" : "unparseable", envelope?.error.code ?? null, envelope?.error.request_id ?? null);
  logRequest(debug);
  throw new ReadError(debug);
};

/** SCREENS.md 3: the connection-lost banner shows after a read fails with a timeout, network error or 503. */
export const isConnectionFailure = (error: unknown): boolean =>
  error instanceof ReadError && (error.kind === "timeout" || error.kind === "network" || error.status === 503);
```

Replace `frontend/src/lib/queryClient.ts` with:

```ts
import { QueryCache, QueryClient, type QueryMeta } from "@tanstack/react-query";

export type ReadHooks = {
  onReadError?: (error: unknown, meta: QueryMeta | undefined) => void;
  onReadSuccess?: (meta: QueryMeta | undefined) => void;
};

/**
 * No automatic retries anywhere (brief rule 2). A retry would hide a failover from the user
 * and the measurement. The cache hooks feed the connection-lost banner (SCREENS.md 3).
 */
export const createQueryClient = (hooks: ReadHooks = {}): QueryClient =>
  new QueryClient({
    queryCache: new QueryCache({
      onError: (error, query) => hooks.onReadError?.(error, query.meta),
      onSuccess: (_data, query) => hooks.onReadSuccess?.(query.meta),
    }),
    defaultOptions: {
      queries: { retry: false, refetchOnWindowFocus: false },
      mutations: { retry: false },
    },
  });
```

Run: `npx vitest run src/lib/ids.test.ts src/lib/reads.test.ts src/lib/queryClient.test.ts`
Expected: PASS.

- [ ] **Step 5: Write the app contexts, queries and active account**

Create `frontend/src/app/ApiContext.tsx`:

```tsx
import { createContext, useContext } from "react";
import { api, type ApiClient } from "../lib/api";

/** The one API client (SCREENS.md 1.4.4). Tests provide a client with an absolute base URL. */
export const ApiContext = createContext<ApiClient>(api);

export const useApi = (): ApiClient => useContext(ApiContext);
```

Create `frontend/src/app/AppConfig.tsx`:

```tsx
import { createContext, useContext } from "react";

/** Poll intervals from SCREENS.md 1.5. Tests shorten them. */
export type Intervals = { runStatusMs: number; unreadMs: number; statusMs: number };

export const DEFAULT_INTERVALS: Intervals = { runStatusMs: 5000, unreadMs: 30_000, statusMs: 5000 };

export const IntervalsContext = createContext<Intervals>(DEFAULT_INTERVALS);

export const useIntervals = (): Intervals => useContext(IntervalsContext);
```

Create `frontend/src/app/connection.ts`:

```ts
import { createContext, useContext, useSyncExternalStore } from "react";
import type { ReadHooks } from "../lib/queryClient";
import { isConnectionFailure } from "../lib/reads";

export type ConnectionStore = { subscribe: (listener: () => void) => () => void; isLost: () => boolean; hooks: ReadHooks };

/**
 * Connection-lost state (SCREENS.md 3): set by a read that fails with a timeout, network error
 * or 503, cleared by the next successful read. Writes use the outcome model instead.
 */
export const createConnectionStore = (): ConnectionStore => {
  let lost = false;
  const listeners = new Set<() => void>();
  const set = (next: boolean) => {
    if (next === lost) return;
    lost = next;
    listeners.forEach((listener) => listener());
  };
  // L1 opts out: a failing L1 means "no run", not "wallet unreachable" (CC-043).
  const tracks = (meta: Record<string, unknown> | undefined) => meta?.tracksConnection !== false;
  return {
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    isLost: () => lost,
    hooks: {
      onReadError: (error, meta) => {
        if (tracks(meta) && isConnectionFailure(error)) set(true);
      },
      onReadSuccess: (meta) => {
        if (tracks(meta)) set(false);
      },
    },
  };
};

export const ConnectionContext = createContext<ConnectionStore | null>(null);

export const useConnectionLost = (): boolean => {
  const store = useContext(ConnectionContext);
  if (!store) throw new Error("useConnectionLost needs AppProviders");
  return useSyncExternalStore(store.subscribe, store.isLost);
};
```

Create `frontend/src/app/queries.ts`:

```ts
import type { components } from "../api/schema";
import type { ApiClient } from "../lib/api";
import { runRead } from "../lib/reads";

export type Account = components["schemas"]["Account"];

/** Query keys share a prefix per account, so one invalidation refreshes every read of it. */
export const queryKeys = {
  accounts: () => ["accounts"] as const,
  account: (id: string) => ["account", id] as const,
  unread: (accountId: string) => ["notifications", accountId, "unread"] as const,
};

/** A2 on the primary: does this account exist? */
export const readAccount = (api: ApiClient, id: string): Promise<Account> =>
  runRead({ method: "GET", path: `/api/accounts/${id}` }, () => api.GET("/api/accounts/{account_id}", { params: { path: { account_id: id } } }));

/** Q1: the first 50 accounts, for the picker (SCREENS.md 1.8). */
export const readAccounts = (api: ApiClient) =>
  runRead({ method: "GET", path: "/api/query/accounts?limit=50" }, () => api.GET("/api/query/accounts", { params: { query: { limit: 50 } } }));

/** N2 with limit 1: only unread_count is used (G3). */
export const readUnreadCount = async (api: ApiClient, accountId: string): Promise<number> => {
  const page = await runRead({ method: "GET", path: `/api/notifications?account_id=${accountId}&limit=1` }, () =>
    api.GET("/api/notifications", { params: { query: { account_id: accountId, limit: 1 } } }),
  );
  return page.unread_count;
};
```

Create `frontend/src/app/useWalletQuery.ts`:

```ts
import { useQuery, type QueryKey, type UseQueryResult } from "@tanstack/react-query";

export type WalletQueryOptions<T> = {
  queryKey: QueryKey;
  queryFn: () => Promise<T>;
  enabled?: boolean;
  refetchInterval?: number;
  meta?: Record<string, unknown>;
};

/** Every read in the app goes through here. Task 5 adds the read freeze (SCREENS.md 1.6). */
export const useWalletQuery = <T>(options: WalletQueryOptions<T>): UseQueryResult<T, Error> =>
  useQuery({
    queryKey: options.queryKey,
    queryFn: options.queryFn,
    enabled: options.enabled ?? true,
    refetchInterval: options.refetchInterval ?? false,
    meta: options.meta,
  });
```

Create `frontend/src/app/activeAccount.tsx`:

```tsx
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { isUuid } from "../lib/ids";
import { ReadError } from "../lib/reads";
import { readStorage, writeStorage } from "../lib/storage";
import { useApi } from "./ApiContext";
import { queryKeys, readAccount, type Account } from "./queries";
import { useWalletQuery } from "./useWalletQuery";

/** SCREENS.md 1.8: the active account survives reloads in localStorage. */
export const ACTIVE_ACCOUNT_KEY = "vl-active-account";

type ActiveAccountValue = { accountId: string | null; account: Account | undefined; setAccountId: (id: string | null) => void };

const ActiveAccountContext = createContext<ActiveAccountValue | null>(null);

const readSaved = (): string | null => {
  const saved = readStorage("local", ACTIVE_ACCOUNT_KEY);
  if (saved !== null && !isUuid(saved)) {
    console.warn(`Ignoring a saved active account that is not an ID: "${saved}"`);
    return null;
  }
  return saved;
};

export const ActiveAccountProvider = ({ children }: { children: ReactNode }) => {
  const api = useApi();
  const [accountId, setState] = useState<string | null>(readSaved);
  const setAccountId = useCallback((id: string | null) => {
    writeStorage("local", ACTIVE_ACCOUNT_KEY, id);
    setState(id);
  }, []);

  const query = useWalletQuery({
    queryKey: queryKeys.account(accountId ?? ""),
    queryFn: () => readAccount(api, accountId ?? ""),
    enabled: accountId !== null,
  });

  // Only a 404 from the primary proves the account is gone (for example after a reseed).
  // Any other failure keeps it: the check can run again later (CC-043).
  const missing = query.error instanceof ReadError && query.error.status === 404;
  useEffect(() => {
    if (!missing) return;
    console.warn("The saved active account no longer exists, so it was cleared");
    setAccountId(null);
  }, [missing, setAccountId]);

  const value = useMemo(() => ({ accountId, account: query.data, setAccountId }), [accountId, query.data, setAccountId]);
  return <ActiveAccountContext.Provider value={value}>{children}</ActiveAccountContext.Provider>;
};

export const useActiveAccount = (): ActiveAccountValue => {
  const value = useContext(ActiveAccountContext);
  if (!value) throw new Error("useActiveAccount needs ActiveAccountProvider");
  return value;
};

/** For pages under RequireAccount, where an active account always exists. */
export const useRequiredAccount = (): { accountId: string; account: Account | undefined } => {
  const { accountId, account } = useActiveAccount();
  if (accountId === null) throw new Error("useRequiredAccount used outside RequireAccount");
  return { accountId, account };
};
```

Create `frontend/src/app/RequireAccount.tsx`:

```tsx
import { Fragment, type ReactNode } from "react";
import { Navigate } from "react-router";
import { useActiveAccount } from "./activeAccount";

export type NeedsAccountState = { needsAccount: true };

export const isNeedsAccountState = (state: unknown): state is NeedsAccountState =>
  typeof state === "object" && state !== null && "needsAccount" in state && state.needsAccount === true;

/**
 * SCREENS.md 1.8.3: without an active account, go to /accounts/new with a note. Keying by the
 * account ID resets page state (forms, cursors, outcomes) when the user switches accounts.
 */
export const RequireAccount = ({ children }: { children: ReactNode }) => {
  const { accountId } = useActiveAccount();
  if (accountId === null) {
    const state: NeedsAccountState = { needsAccount: true };
    return <Navigate to="/accounts/new" replace state={state} />;
  }
  return <Fragment key={accountId}>{children}</Fragment>;
};
```

- [ ] **Step 6: Write the shell pieces**

Create `frontend/src/app/MainNav.tsx`:

```tsx
import { NavLink } from "react-router";
import { cn } from "../lib/cn";

const LINKS = [
  { to: "/", label: "Home", end: true },
  { to: "/activity", label: "Activity", end: false },
  { to: "/notifications", label: "Notifications", end: false },
  { to: "/status", label: "Status", end: false },
] as const;

/** SCREENS.md 3.1: Home, Activity, Notifications, Status. NavLink sets aria-current on the active one. */
export const MainNav = () => (
  <ul className="flex flex-col gap-xs sm:flex-row sm:gap-sm">
    {LINKS.map((link) => (
      <li key={link.to}>
        <NavLink
          to={link.to}
          end={link.end}
          className={({ isActive }) =>
            cn(
              "inline-flex h-control-md items-center rounded-md px-sm text-label-lg transition-colors duration-150",
              isActive ? "text-fg underline decoration-accent decoration-2 underline-offset-8" : "text-fg-muted hover:text-fg",
            )
          }
        >
          {link.label}
        </NavLink>
      </li>
    ))}
  </ul>
);
```

Create `frontend/src/app/AccountSwitcher.tsx`:

```tsx
import { useQueryClient } from "@tanstack/react-query";
import { useRef, useState, type FormEvent } from "react";
import { Button } from "../components/actions/Button";
import { Popover } from "../components/disclosure/Popover";
import { AccountPicker, type AccountOption } from "../components/forms/AccountPicker";
import { Field } from "../components/forms/Field";
import { TextInput } from "../components/forms/TextInput";
import { isUuid } from "../lib/ids";
import { ReadError } from "../lib/reads";
import { useActiveAccount } from "./activeAccount";
import { useApi } from "./ApiContext";
import { queryKeys, readAccount, readAccounts } from "./queries";
import { useWalletQuery } from "./useWalletQuery";

/** "Find by ID" (SCREENS.md 1.8.2): checks the ID with A2 before switching to it. */
const FindAccountForm = ({ onFound }: { onFound: (id: string) => void }) => {
  const api = useApi();
  const queryClient = useQueryClient();
  const formRef = useRef<HTMLFormElement>(null);
  const [value, setValue] = useState("");
  const [error, setError] = useState<string | undefined>();
  const [checking, setChecking] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const id = value.trim();
    if (!isUuid(id)) {
      setError("Enter a full account ID.");
      return;
    }
    setChecking(true);
    try {
      await queryClient.fetchQuery({ queryKey: queryKeys.account(id), queryFn: () => readAccount(api, id) });
      setError(undefined);
      setValue("");
      onFound(id);
      const popover = formRef.current?.closest<HTMLElement>("[popover]");
      if (popover && typeof popover.hidePopover === "function") popover.hidePopover();
    } catch (caught) {
      const notFound = caught instanceof ReadError && caught.status === 404;
      if (!notFound) console.warn("Find by ID: the account check failed", caught);
      setError(notFound ? "No account with that ID." : "Can't check that ID right now. Try again in a moment.");
    } finally {
      setChecking(false);
    }
  };

  return (
    <form ref={formRef} onSubmit={(event) => void submit(event)} className="flex flex-col gap-sm">
      <Field label="Account ID" error={error}>
        {(control) => <TextInput {...control} value={value} onChange={(event) => setValue(event.target.value)} autoComplete="off" spellCheck={false} />}
      </Field>
      <Button type="submit" variant="secondary" loading={checking}>
        Use this account
      </Button>
    </form>
  );
};

/** Active account picker (SCREENS.md 1.8): the first 50 accounts from Q1, plus Find by ID. */
export const AccountSwitcher = () => {
  const api = useApi();
  const { accountId, account, setAccountId } = useActiveAccount();
  const accounts = useWalletQuery({ queryKey: queryKeys.accounts(), queryFn: () => readAccounts(api) });

  const options: AccountOption[] = (accounts.data?.items ?? []).map((item) => ({ id: item.id, ownerName: item.owner_name }));
  // The active account may be beyond the first 50, or the list may have failed: keep it selectable.
  if (accountId !== null && !options.some((option) => option.id === accountId)) {
    options.unshift({ id: accountId, ownerName: account?.owner_name ?? "Current account" });
  }

  return (
    <div className="flex flex-wrap items-center gap-xs">
      <AccountPicker aria-label="Active account" accounts={options} value={accountId ?? ""} onChange={setAccountId} className="max-w-[16rem]" />
      <Popover label="Find by ID">
        <FindAccountForm onFound={setAccountId} />
      </Popover>
    </div>
  );
};
```

Create `frontend/src/app/NotificationBell.tsx`:

```tsx
import { Bell } from "lucide-react";
import { Link } from "react-router";
import { useActiveAccount } from "./activeAccount";
import { useApi } from "./ApiContext";
import { useIntervals } from "./AppConfig";
import { queryKeys, readUnreadCount } from "./queries";
import { useWalletQuery } from "./useWalletQuery";

/** Bell with the unread count (SCREENS.md 3.1), polled every 30s (SCREENS.md 1.5). */
export const NotificationBell = () => {
  const api = useApi();
  const { unreadMs } = useIntervals();
  const { accountId } = useActiveAccount();
  const unread = useWalletQuery({
    queryKey: queryKeys.unread(accountId ?? ""),
    queryFn: () => readUnreadCount(api, accountId ?? ""),
    enabled: accountId !== null,
    refetchInterval: unreadMs,
  });
  const count = unread.data ?? 0;
  return (
    <Link
      to="/notifications"
      aria-label={count > 0 ? `Notifications, ${count} unread` : "Notifications"}
      className="relative inline-flex size-control-md items-center justify-center rounded-md text-fg transition-colors duration-150 hover:bg-muted"
    >
      <Bell aria-hidden className="size-5" />
      {count > 0 ? (
        <span aria-hidden className="absolute top-1 right-1 min-w-5 rounded-full bg-accent px-1 text-center text-label-sm text-on-accent">
          {count > 99 ? "99+" : count}
        </span>
      ) : null}
    </Link>
  );
};
```

Create `frontend/src/app/RouteError.tsx`:

```tsx
import { useEffect } from "react";
import { useRouteError } from "react-router";
import { ErrorBoundaryPage } from "../components/failover/ErrorBoundaryPage";
import { flags } from "../config";

/** SCREENS.md 4.9.2: wraps each route. Debug mode adds the error message and stack. */
export const RouteError = () => {
  const error = useRouteError();
  useEffect(() => {
    console.error("A route stopped working", error);
  }, [error]);
  return <ErrorBoundaryPage error={error} showDetail={flags.debug} />;
};
```

Create `frontend/src/pages/NotFoundPage.tsx`:

```tsx
import { Link } from "react-router";
import { buttonClasses } from "../components/actions/Button";

/** SCREENS.md 4.9.1. */
export const NotFoundPage = () => (
  <section className="mx-auto flex max-w-form flex-col items-start gap-md py-xl">
    <h1 className="text-headline-sm text-fg">Page not found.</h1>
    <Link to="/" className={buttonClasses("secondary")}>
      Go to home
    </Link>
  </section>
);
```

Create `frontend/src/pages/OpenAccountPage.tsx` (Task 8g adds the form):

```tsx
import { useLocation } from "react-router";
import { isNeedsAccountState } from "../app/RequireAccount";
import { InlineAlert } from "../components/feedback/InlineAlert";
import { PageHeader } from "../components/layout/PageHeader";

/** SCREENS.md 4.7. */
export const OpenAccountPage = () => {
  const location = useLocation();
  return (
    <div className="mx-auto flex max-w-form flex-col gap-md">
      <PageHeader title="Open account" />
      {isNeedsAccountState(location.state) ? <InlineAlert variant="info" title="Pick an account or open a new one." /> : null}
    </div>
  );
};
```

Create `frontend/src/app/Shell.tsx`:

```tsx
import { Link, Outlet } from "react-router";
import { ThemeToggle } from "../components/actions/ThemeToggle";
import { ConnectionLostBanner } from "../components/failover/ConnectionLostBanner";
import { AppShell } from "../components/layout/AppShell";
import { flags } from "../config";
import { DevToolbar } from "../dev/DevToolbar";
import { AccountSwitcher } from "./AccountSwitcher";
import { useConnectionLost } from "./connection";
import { MainNav } from "./MainNav";
import { NotificationBell } from "./NotificationBell";

/** Banners under the header in order: run lock (Task 5), then connection lost (SCREENS.md 3.2). */
const Banners = () => {
  const lost = useConnectionLost();
  return lost ? <ConnectionLostBanner /> : null;
};

/** Global shell (SCREENS.md 3). The dev toolbar appears only with the mock API (SCREENS.md 2.3). */
export const Shell = () => (
  <>
    <AppShell
      brand={
        <Link to="/" className="text-label-lg text-fg">
          Wallet
        </Link>
      }
      nav={<MainNav />}
      accountPicker={<AccountSwitcher />}
      notifications={<NotificationBell />}
      themeToggle={<ThemeToggle />}
      banners={<Banners />}
    >
      <Outlet />
    </AppShell>
    {flags.mock ? <DevToolbar /> : null}
  </>
);
```

Create `frontend/src/app/AppProviders.tsx`:

```tsx
import { QueryClientProvider } from "@tanstack/react-query";
import { useMemo, useState, type ReactNode } from "react";
import { ToastProvider } from "../components/feedback/Toast";
import { api, type ApiClient } from "../lib/api";
import { createQueryClient } from "../lib/queryClient";
import { ActiveAccountProvider } from "./activeAccount";
import { ApiContext } from "./ApiContext";
import { DEFAULT_INTERVALS, IntervalsContext, type Intervals } from "./AppConfig";
import { ConnectionContext, createConnectionStore } from "./connection";

export type AppProvidersProps = { client?: ApiClient; intervals?: Partial<Intervals>; children: ReactNode };

/** Everything the screens share, created once per app instance so each test starts clean. */
export const AppProviders = ({ client = api, intervals, children }: AppProvidersProps) => {
  const [connection] = useState(createConnectionStore);
  const [queryClient] = useState(() => createQueryClient(connection.hooks));
  const config = useMemo(() => ({ ...DEFAULT_INTERVALS, ...intervals }), [intervals]);
  return (
    <QueryClientProvider client={queryClient}>
      <ApiContext.Provider value={client}>
        <IntervalsContext.Provider value={config}>
          <ConnectionContext.Provider value={connection}>
            <ToastProvider>
              <ActiveAccountProvider>{children}</ActiveAccountProvider>
            </ToastProvider>
          </ConnectionContext.Provider>
        </IntervalsContext.Provider>
      </ApiContext.Provider>
    </QueryClientProvider>
  );
};
```

Replace `frontend/src/App.tsx` with:

```tsx
import { createBrowserRouter } from "react-router";
import { RouterProvider } from "react-router/dom";
import { AppProviders } from "./app/AppProviders";
import { routes } from "./routes";

const router = createBrowserRouter(routes);

export const App = () => (
  <AppProviders>
    <RouterProvider router={router} />
  </AppProviders>
);
```

Replace `frontend/src/routes.tsx` with:

```tsx
import { lazy, Suspense } from "react";
import type { RouteObject } from "react-router";
import { RequireAccount } from "./app/RequireAccount";
import { RouteError } from "./app/RouteError";
import { Shell } from "./app/Shell";
import { FoundationPage } from "./FoundationPage";
import { NotFoundPage } from "./pages/NotFoundPage";
import { OpenAccountPage } from "./pages/OpenAccountPage";

// Critical: the ternary is replaced at build time. In production import.meta.env.DEV is
// false, so the dynamic import and the page are dropped from the bundle (brief 7.2 item 3).
const ComponentsPage = import.meta.env.DEV ? lazy(() => import("./dev/ComponentsPage")) : null;

export const routes: RouteObject[] = [
  {
    element: <Shell />,
    errorElement: <RouteError />,
    children: [
      {
        // Pathless route: a page error renders here, inside the shell (CC-043).
        errorElement: <RouteError />,
        children: [
          { index: true, element: <RequireAccount><FoundationPage /></RequireAccount> },
          { path: "accounts/new", element: <OpenAccountPage /> },
          { path: "*", element: <NotFoundPage /> },
        ],
      },
    ],
  },
  ...(ComponentsPage
    ? [
        {
          path: "/dev/components",
          element: (
            <Suspense fallback={null}>
              <ComponentsPage />
            </Suspense>
          ),
        },
      ]
    : []),
];
```

- [ ] **Step 7: Write the test harness**

Create `frontend/src/test/renderApp.tsx`:

```tsx
import { render } from "@testing-library/react";
import type { HttpHandler } from "msw";
import { createMemoryRouter } from "react-router";
import { RouterProvider } from "react-router/dom";
import { ACTIVE_ACCOUNT_KEY } from "../app/activeAccount";
import type { Intervals } from "../app/AppConfig";
import { AppProviders } from "../app/AppProviders";
import { createMockDb, type MockDb } from "../mocks/db";
import { FIXTURE_IDS } from "../mocks/fixtures";
import { createHandlers } from "../mocks/handlers";
import type { Scenario } from "../mocks/scenarios";
import { routes } from "../routes";
import { requestLog, server, testApiClient } from "./server";

export type RenderAppOptions = {
  path?: string;
  state?: unknown;
  scenario?: Scenario;
  /** Defaults to Aisyah; null starts with no active account. */
  activeAccountId?: string | null;
  db?: MockDb;
  intervals?: Partial<Intervals>;
  timeoutMs?: number;
  /** Delay of the slow scenario (default 20ms). */
  slowMs?: number;
  /** Handlers that take precedence over the mock API, for one-off failures. */
  overrides?: HttpHandler[];
};

// Long intervals by default so polls do not add noise; tests that need polling shorten them.
const TEST_INTERVALS: Intervals = { runStatusMs: 60_000, unreadMs: 60_000, statusMs: 60_000 };

/** Renders the real routes against the mock API, with fresh state for every call. */
export const renderApp = ({
  path = "/",
  state,
  scenario: initialScenario = "normal",
  activeAccountId = FIXTURE_IDS.aisyah,
  db = createMockDb(),
  intervals,
  timeoutMs = 200,
  slowMs = 20,
  overrides = [],
}: RenderAppOptions = {}) => {
  let scenario = initialScenario;
  // Handlers passed first take precedence, so overrides win over the mock API.
  server.use(...overrides, ...createHandlers(db, { scenario: () => scenario, slowMs }));
  if (activeAccountId !== null) window.localStorage.setItem(ACTIVE_ACCOUNT_KEY, activeAccountId);
  const router = createMemoryRouter(routes, { initialEntries: [state === undefined ? path : { pathname: path, state }] });
  const view = render(
    <AppProviders client={testApiClient(timeoutMs)} intervals={{ ...TEST_INTERVALS, ...intervals }}>
      <RouterProvider router={router} />
    </AppProviders>,
  );
  return {
    ...view,
    db,
    router,
    requests: requestLog,
    setScenario: (next: Scenario) => {
      scenario = next;
    },
  };
};
```

- [ ] **Step 8: Write the failing shell tests**

Create `frontend/src/app/shell.test.tsx`:

```tsx
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { createMemoryRouter } from "react-router";
import { RouterProvider } from "react-router/dom";
import { expect, test, vi } from "vitest";
import { FIXTURE_IDS } from "../mocks/fixtures";
import { errorBody } from "../mocks/handlers";
import { renderApp } from "../test/renderApp";
import { ACTIVE_ACCOUNT_KEY } from "./activeAccount";
import { RouteError } from "./RouteError";

const LOST = "Can't reach the wallet service. Showing the last data received.";
const unavailable = () => HttpResponse.json(errorBody("DB_UNAVAILABLE", "down"), { status: 503 });

test("the header has the app name, the four links, the account picker, the bell and the theme toggle", async () => {
  renderApp();
  expect(screen.getByRole("link", { name: "Wallet" })).toHaveAttribute("href", "/");
  for (const name of ["Home", "Activity", "Notifications", "Status"]) {
    expect(screen.getAllByRole("link", { name })[0]).toBeInTheDocument();
  }
  expect(screen.getByRole("combobox", { name: "Active account" })).toBeInTheDocument();
  expect(screen.getByRole("group", { name: "Theme" })).toBeInTheDocument();
  expect(await screen.findByRole("link", { name: "Notifications, 2 unread" })).toHaveAttribute("href", "/notifications");
});

test("with no active account the app goes to /accounts/new with a note", async () => {
  const { router } = renderApp({ activeAccountId: null });
  expect(await screen.findByText("Pick an account or open a new one.")).toBeInTheDocument();
  expect(router.state.location.pathname).toBe("/accounts/new");
});

test("a saved account that no longer exists is cleared, with the same note", async () => {
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
  renderApp({ activeAccountId: "0f0e0d0c-0b0a-4908-8706-050403020100" });
  expect(await screen.findByText("Pick an account or open a new one.")).toBeInTheDocument();
  expect(window.localStorage.getItem(ACTIVE_ACCOUNT_KEY)).toBeNull();
});

test("a saved value that is not an ID is ignored", async () => {
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
  window.localStorage.setItem(ACTIVE_ACCOUNT_KEY, "garbage");
  renderApp({ activeAccountId: null });
  expect(await screen.findByText("Pick an account or open a new one.")).toBeInTheDocument();
});

test("the picker lists Q1 accounts and switching saves the choice", async () => {
  renderApp();
  const picker = screen.getByRole("combobox", { name: "Active account" });
  await within(picker).findByRole("option", { name: /Daniel Tan/ });
  fireEvent.change(picker, { target: { value: FIXTURE_IDS.daniel } });
  expect(picker).toHaveValue(FIXTURE_IDS.daniel);
  expect(window.localStorage.getItem(ACTIVE_ACCOUNT_KEY)).toBe(FIXTURE_IDS.daniel);
});

test("Find by ID checks the ID with A2 before switching", async () => {
  renderApp();
  // Wait for the first reads: from Task 5 on, the button is disabled until L1 has answered.
  await within(screen.getByRole("combobox", { name: "Active account" })).findByRole("option", { name: /Daniel Tan/ });
  const input = screen.getByLabelText("Account ID");
  fireEvent.change(input, { target: { value: "not an id" } });
  fireEvent.click(screen.getByRole("button", { name: "Use this account" }));
  expect(await screen.findByText("Enter a full account ID.")).toBeInTheDocument();

  fireEvent.change(input, { target: { value: "0f0e0d0c-0b0a-4908-8706-050403020100" } });
  fireEvent.click(screen.getByRole("button", { name: "Use this account" }));
  expect(await screen.findByText("No account with that ID.")).toBeInTheDocument();

  fireEvent.change(input, { target: { value: FIXTURE_IDS.ravi } });
  fireEvent.click(screen.getByRole("button", { name: "Use this account" }));
  await waitFor(() => expect(window.localStorage.getItem(ACTIVE_ACCOUNT_KEY)).toBe(FIXTURE_IDS.ravi));
});

test("the connection-lost banner shows after a failed read and clears on the next successful one", async () => {
  // Every read but L1 fails until `down` flips, so no other read can clear the banner first.
  let down = true;
  const failReads = http.all("*/api/*", ({ request }) => (down && !request.url.includes("/loadgen/") ? unavailable() : undefined));
  renderApp({ intervals: { unreadMs: 150 }, overrides: [failReads] });
  expect(await screen.findByText(LOST)).toBeInTheDocument();
  down = false;
  await waitFor(() => expect(screen.queryByText(LOST)).not.toBeInTheDocument(), { timeout: 2000 });
});

test("a failing L1 never shows the connection-lost banner", async () => {
  renderApp({ overrides: [http.get("*/api/loadgen/status", unavailable)] });
  await within(screen.getByRole("combobox", { name: "Active account" })).findByRole("option", { name: /Daniel Tan/ });
  expect(screen.queryByText(LOST)).not.toBeInTheDocument();
});

test("an unknown path shows Page not found inside the shell", async () => {
  renderApp({ path: "/nowhere" });
  expect(screen.getByRole("heading", { level: 1, name: "Page not found." })).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "Go to home" })).toHaveAttribute("href", "/");
  expect(screen.getByRole("link", { name: "Wallet" })).toBeInTheDocument();
});

test("the route error boundary shows the SCREENS.md 4.9 page, with detail in debug mode, and logs the error", () => {
  const logged = vi.spyOn(console, "error").mockImplementation(() => undefined);
  const Boom = () => {
    throw new Error("kaboom");
  };
  const router = createMemoryRouter([{ path: "/", element: <Boom />, errorElement: <RouteError /> }]);
  render(<RouterProvider router={router} />);
  expect(screen.getByRole("heading", { name: "This page stopped working." })).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Reload" })).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "Go to home" })).toBeInTheDocument();
  expect(screen.getByText(/Error: kaboom/)).toBeInTheDocument();
  expect(logged).toHaveBeenCalledWith("A route stopped working", expect.any(Error));
});
```

Replace `frontend/src/routes.test.tsx` with:

```tsx
import { render, screen } from "@testing-library/react";
import { createMemoryRouter } from "react-router";
import { RouterProvider } from "react-router/dom";
import { expect, test } from "vitest";
import { ToastProvider } from "./components/feedback/Toast";
import { routes } from "./routes";
import { renderApp } from "./test/renderApp";

test("the home route renders inside the shell", async () => {
  renderApp();
  expect(await screen.findByRole("link", { name: "Wallet" })).toBeInTheDocument();
});

test("the dev component page is registered in dev builds", async () => {
  const router = createMemoryRouter(routes, { initialEntries: ["/dev/components"] });
  render(
    <ToastProvider>
      <RouterProvider router={router} />
    </ToastProvider>,
  );
  expect(await screen.findByRole("heading", { level: 1, name: "Component review" })).toBeInTheDocument();
});
```

- [ ] **Step 9: Run the shell tests**

Run: `npx vitest run src/app src/routes.test.tsx`
Expected: PASS, 10 shell tests and 2 route tests. If "Find by ID" cannot find the field, check that `Popover` renders its content in the DOM. jsdom does not implement the popover attribute, so the content is always present there.

- [ ] **Step 10: Run the suite, typecheck and build, and look at it**

Run: `npm test && npm run typecheck && npm run build`
Expected: all pass. Then run `npm run dev:mock` in the background and open `http://localhost:5173/` with the Playwright browser tools. Expected: the shell renders with the Wallet link, the four links, the account picker showing Aisyah Rahman, the bell with 2 unread, the theme toggle, and the developer toolbar at the bottom. At a width under 640px, the navigation moves into the menu. Stop the dev server afterwards.

- [ ] **Step 11: Commit**

```bash
git add ../docs/dev-notes/checkpoint-c.md src/lib src/app src/pages src/test/renderApp.tsx src/App.tsx src/routes.tsx src/routes.test.tsx
git commit -m "phase-c/4: add the shell, active account, connection-lost banner and route error boundary

Co-Authored-By: Claude <claude@anthropic.com>"
```

---

### Task 5: Run lock and read freeze (brief step 5)

**Files:**
- Create: `frontend/src/app/runStatus.tsx`
- Modify: `frontend/src/app/useWalletQuery.ts` (freeze), `frontend/src/app/queries.ts` (L1), `frontend/src/app/AppProviders.tsx`, `frontend/src/app/Shell.tsx` (run-lock banner), `frontend/src/app/AccountSwitcher.tsx` (disabled while frozen), `frontend/src/lib/queryClient.ts` (`refetchOnReconnect: false`)
- Test: `frontend/src/app/runStatus.test.tsx`, `frontend/src/lib/queryClient.test.ts` (add), `frontend/src/test/guards.test.ts` (add)
- Notes: CC-044 in `docs/dev-notes/checkpoint-c.md`

**Interfaces:**
- Consumes: `useApi`, `useIntervals`, `queryKeys`, `useWalletQuery`, `renderApp`, `requestLog`, `resetRequestLog` (Task 4); `RunLockBanner` (Phase B).
- Produces:
  - `RunStatus = { known: boolean; running: boolean; reachable: boolean | null; runId: string | null; endsAt: string | null; checkedAt: string | null }`.
  - `RunStatusProvider`, `useRunStatus(): RunStatus`, `useFrozen(): boolean` (true before L1 first answers and while it reports `running`).
  - `useFreezeReason(): string | null`. It gives `RUN_LOCK_REASON` ("Paused while an experiment run is in progress.") while running, `"Checking for an experiment run."` before the first L1 answer, and otherwise null. Pass it as `disabledReason` on every write or user-triggered request control.
  - `queryKeys.loadgen()`, `readLoadgen(api)`.
  - `useWalletQuery` now disables every read while frozen. Only `runStatus.tsx` calls `useQuery` directly, and a guard test enforces it.

- [ ] **Step 1: Log the freeze decision and the query client change**

Append to `docs/dev-notes/checkpoint-c.md`:

```markdown
### CC-044 · Decision · Phase C · 2026-09-26
- **What:** The read freeze (SCREENS.md 1.6) is enforced in one place, `useWalletQuery`, which disables every read and poll while frozen. A guard test fails if any other file calls `useQuery`, except the L1 poll itself. "Frozen" also covers the moment before L1 first answers, so the app never fires a burst of reads into a run that has already started. When L1 turns idle, the reads on screen become enabled again, and each one fetches once because its data is stale. Controls that trigger a request (Review, Send, Top up, Open account, Check status, Find by ID, search, Mark all as read, Export) are disabled with the reason "Paused while an experiment run is in progress." The query client also sets `refetchOnReconnect: false`, so a browser "online" event cannot fire reads during a run (CC-040).
- **Why:** SCREENS.md 1.6 allows no request except L1 while `running`. A per-screen check could be forgotten on one screen. A central gate plus a guard test cannot.
- **Alternatives:** Pause the whole QueryClient (rejected: TanStack Query has no global pause that also blocks `fetchQuery`, and user-triggered requests still need disabled controls).
- **Affects:** `frontend/src/app/useWalletQuery.ts`, `frontend/src/app/runStatus.tsx`, `frontend/src/lib/queryClient.ts`
- **Needs review:** No
```

- [ ] **Step 2: Write the failing tests**

Add to `frontend/src/lib/queryClient.test.ts`:

```ts
test("reads do not refetch when the browser comes back online (CC-040)", () => {
  expect(createQueryClient().getDefaultOptions().queries?.refetchOnReconnect).toBe(false);
});
```

Add to `frontend/src/test/guards.test.ts`:

```ts
test("reads go through useWalletQuery so the read freeze cannot be skipped (CC-044)", () => {
  const allowed = new Set(["app/useWalletQuery.ts", "app/runStatus.tsx"]);
  expect(offenders(/\buseQuery\(/, (path) => allowed.has(path) || path.endsWith(".test.ts") || path.endsWith(".test.tsx"))).toEqual([]);
});
```

Create `frontend/src/app/runStatus.test.tsx`:

```tsx
import { screen, waitFor } from "@testing-library/react";
import { delay, http, HttpResponse } from "msw";
import { expect, test } from "vitest";
import { errorBody } from "../mocks/handlers";
import { renderApp } from "../test/renderApp";
import { resetRequestLog } from "../test/server";

const RUN_BANNER = /An experiment run is in progress/;
const L1 = "GET /api/loadgen/status";
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

test("while L1 reports running, the banner shows and nothing but L1 is requested", async () => {
  const { requests } = renderApp({ scenario: "run-active", intervals: { runStatusMs: 50, unreadMs: 50 } });
  expect(await screen.findByText(RUN_BANNER)).toBeInTheDocument();
  await sleep(300);
  expect(requests.filter((entry) => entry === L1).length).toBeGreaterThanOrEqual(3);
  expect(requests.filter((entry) => entry !== L1)).toEqual([]);
});

test("controls that would send a request are disabled with the reason", async () => {
  renderApp({ scenario: "run-active" });
  await screen.findByText(RUN_BANNER);
  expect(screen.getByRole("button", { name: "Use this account" })).toBeDisabled();
  expect(screen.getAllByText("Paused while an experiment run is in progress.").length).toBeGreaterThan(0);
});

test("nothing but L1 is requested before L1 first answers", async () => {
  const { requests } = renderApp({
    overrides: [
      http.get("*/api/loadgen/status", async () => {
        await delay(150);
        return HttpResponse.json({ state: "idle", run_id: null, ends_at: null, checked_at: new Date().toISOString() });
      }),
    ],
  });
  await sleep(100);
  expect(requests).toEqual([L1]);
  await waitFor(() => expect(requests).toContain("GET /api/query/accounts?limit=50"));
});

test("a failing L1 counts as idle (SCREENS.md 1.6)", async () => {
  const { requests } = renderApp({ overrides: [http.get("*/api/loadgen/status", () => HttpResponse.json(errorBody("INTERNAL_ERROR", "x"), { status: 500 }))] });
  await waitFor(() => expect(requests).toContain("GET /api/query/accounts?limit=50"));
  expect(screen.queryByText(RUN_BANNER)).not.toBeInTheDocument();
});

test("when the run ends the banner clears and each read on screen refetches exactly once", async () => {
  const { requests, setScenario } = renderApp({ scenario: "run-active", intervals: { runStatusMs: 50 } });
  await screen.findByText(RUN_BANNER);
  setScenario("normal");
  resetRequestLog();
  await waitFor(() => expect(screen.queryByText(RUN_BANNER)).not.toBeInTheDocument());
  await sleep(300);
  const reads = requests.filter((entry) => entry !== L1);
  expect(reads.filter((entry) => entry === "GET /api/query/accounts?limit=50")).toHaveLength(1);
  expect(reads.filter((entry) => entry.startsWith("GET /api/accounts/"))).toHaveLength(1);
  expect(reads.filter((entry) => entry.startsWith("GET /api/notifications"))).toHaveLength(1);
});
```

`renderApp`'s `requests` is the shared `requestLog` array, so `resetRequestLog()` empties the same array the test reads.

- [ ] **Step 3: Run them to verify they fail**

Run: `npx vitest run src/app/runStatus.test.tsx src/lib/queryClient.test.ts src/test/guards.test.ts`
Expected: FAIL. No run banner is found, reads happen during `run-active`, and `refetchOnReconnect` is undefined. The guard test passes already; that is expected, since nothing but `useWalletQuery.ts` calls `useQuery` yet.

- [ ] **Step 4: Add L1 to the queries and write the run status provider**

Add to `queryKeys` in `frontend/src/app/queries.ts`:

```ts
  loadgen: () => ["loadgen"] as const,
```

and append to the same file:

```ts
/** L1: never touches a database (G8), and the only request allowed during a run. */
export const readLoadgen = (api: ApiClient) => runRead({ method: "GET", path: "/api/loadgen/status" }, () => api.GET("/api/loadgen/status"));
```

Create `frontend/src/app/runStatus.tsx`:

```tsx
import { useQuery } from "@tanstack/react-query";
import { createContext, useContext, useMemo, type ReactNode } from "react";
import { useApi } from "./ApiContext";
import { useIntervals } from "./AppConfig";
import { queryKeys, readLoadgen } from "./queries";

export type RunStatus = {
  /** False until L1 has answered once, successfully or not. */
  known: boolean;
  running: boolean;
  /** null before the first answer; false when L1 failed (shown as Unreachable on /status). */
  reachable: boolean | null;
  runId: string | null;
  endsAt: string | null;
  checkedAt: string | null;
};

export const RUN_LOCK_REASON = "Paused while an experiment run is in progress.";

const UNKNOWN: RunStatus = { known: false, running: false, reachable: null, runId: null, endsAt: null, checkedAt: null };
// Outside AppProviders (isolated component tests) nothing polls L1, so nothing is frozen.
// Inside the app, RunStatusProvider always supplies the real value.
const NO_PROVIDER: RunStatus = { ...UNKNOWN, known: true };
const RunStatusContext = createContext<RunStatus>(NO_PROVIDER);

/**
 * Polls L1 every 5s, never paused (SCREENS.md 1.5). Critical: this is the only query that
 * bypasses useWalletQuery, because it is the one request allowed during a run (SCREENS.md 1.6).
 */
export const RunStatusProvider = ({ children }: { children: ReactNode }) => {
  const api = useApi();
  const { runStatusMs } = useIntervals();
  const query = useQuery({
    queryKey: queryKeys.loadgen(),
    queryFn: () => readLoadgen(api),
    refetchInterval: runStatusMs,
    refetchIntervalInBackground: true,
    meta: { tracksConnection: false },
  });

  const value = useMemo((): RunStatus => {
    if (query.status === "pending") return UNKNOWN;
    // A generator that cannot answer is not driving a run (SCREENS.md 1.6).
    if (query.status === "error") return { known: true, running: false, reachable: false, runId: null, endsAt: null, checkedAt: null };
    const status = query.data;
    return { known: true, running: status.state === "running", reachable: true, runId: status.run_id, endsAt: status.ends_at, checkedAt: status.checked_at };
  }, [query.status, query.data]);

  return <RunStatusContext.Provider value={value}>{children}</RunStatusContext.Provider>;
};

export const useRunStatus = (): RunStatus => useContext(RunStatusContext);

/** True while no request but L1 may be made. */
export const useFrozen = (): boolean => {
  const { known, running } = useRunStatus();
  return !known || running;
};

/** The disabledReason for any control that would send a request (DESIGN.md 10.1). */
export const useFreezeReason = (): string | null => {
  const { known, running } = useRunStatus();
  if (running) return RUN_LOCK_REASON;
  return known ? null : "Checking for an experiment run.";
};
```

- [ ] **Step 5: Gate every read, wire the provider, the banner and the switcher**

Replace `frontend/src/app/useWalletQuery.ts` with:

```ts
import { useQuery, type QueryKey, type UseQueryResult } from "@tanstack/react-query";
import { useFrozen } from "./runStatus";

export type WalletQueryOptions<T> = {
  queryKey: QueryKey;
  queryFn: () => Promise<T>;
  enabled?: boolean;
  refetchInterval?: number;
  meta?: Record<string, unknown>;
};

/**
 * Every read in the app goes through here (guard test, CC-044). Critical: while frozen the
 * query is disabled and its poll stopped, so a run sees no request but L1 (SCREENS.md 1.6).
 * When the freeze lifts, a stale query fetches once on its own.
 */
export const useWalletQuery = <T>(options: WalletQueryOptions<T>): UseQueryResult<T, Error> => {
  const frozen = useFrozen();
  return useQuery({
    queryKey: options.queryKey,
    queryFn: options.queryFn,
    enabled: !frozen && (options.enabled ?? true),
    refetchInterval: frozen ? false : (options.refetchInterval ?? false),
    meta: options.meta,
  });
};
```

In `frontend/src/lib/queryClient.ts`, change the queries defaults to:

```ts
      queries: { retry: false, refetchOnWindowFocus: false, refetchOnReconnect: false },
```

In `frontend/src/app/AppProviders.tsx`, import `RunStatusProvider` from `./runStatus` and wrap `ActiveAccountProvider` with it:

```tsx
            <ToastProvider>
              <RunStatusProvider>
                <ActiveAccountProvider>{children}</ActiveAccountProvider>
              </RunStatusProvider>
            </ToastProvider>
```

In `frontend/src/app/Shell.tsx`, import `RunLockBanner` from `../components/failover/RunLockBanner` and `useRunStatus` from `./runStatus`, and replace `Banners` with:

```tsx
/** Banners under the header in order: run lock, then connection lost (SCREENS.md 3.2). */
const Banners = () => {
  const lost = useConnectionLost();
  const run = useRunStatus();
  return (
    <>
      {run.running ? <RunLockBanner endsAt={run.endsAt} /> : null}
      {lost ? <ConnectionLostBanner /> : null}
    </>
  );
};
```

In `frontend/src/app/AccountSwitcher.tsx`, import `useFreezeReason` from `./runStatus`. In `FindAccountForm`, add `const freezeReason = useFreezeReason();` and change the button to:

```tsx
      <Button type="submit" variant="secondary" loading={checking} disabled={freezeReason !== null} disabledReason={freezeReason ?? undefined}>
        Use this account
      </Button>
```

Also start `submit` with a guard after `event.preventDefault();`, so pressing Enter in the field cannot bypass the disabled button:

```ts
    if (freezeReason !== null) return;
```

- [ ] **Step 6: Run the tests**

Run: `npx vitest run src/app src/lib/queryClient.test.ts src/test/guards.test.ts`
Expected: PASS: 5 run status tests, the Task 4 shell tests, and the query client and guard tests. If "refetches exactly once" sees 2 of a read, a component is invalidating on the idle transition; the fix belongs in that component, not in the test.

- [ ] **Step 7: Run the suite and typecheck**

Run: `npm test && npm run typecheck`
Expected: all pass.

- [ ] **Step 8: Commit**

```bash
git add ../docs/dev-notes/checkpoint-c.md src/app src/lib/queryClient.ts src/lib/queryClient.test.ts src/test/guards.test.ts
git commit -m "phase-c/5: add the run lock and read freeze driven by L1

Co-Authored-By: Claude <claude@anthropic.com>"
```

---

### Task 6: Read-your-writes balances (brief step 6)

**Files:**
- Create: `frontend/src/lib/instants.ts`, `frontend/src/app/balances.tsx`
- Modify: `frontend/src/app/queries.ts` (Q2), `frontend/src/app/AppProviders.tsx`
- Test: `frontend/src/lib/instants.test.ts`, `frontend/src/app/balances.test.tsx`

**Interfaces:**
- Consumes: `useApi`, `useWalletQuery`, `queryKeys`, `AppProviders` (Task 4); `useRunStatus` (Task 5); `server`, `testApiClient` (Task 1); `createMockDb`, `createHandlers` (Tasks 1 and 2).
- Produces:
  - `instantToNanos(iso: string): bigint` (throws `RangeError` on a malformed value) and `compareInstants(a: string, b: string): -1 | 0 | 1` from `src/lib/instants.ts`.
  - `KnownBalance = { balance: string; updatedAt: string }`, `newerOf(known: KnownBalance | undefined, candidate: KnownBalance): KnownBalance`.
  - `createBalanceStore()`, returning `{ get(id); subscribe(listener); record(id, candidate: KnownBalance): void }`, plus `BalanceStoreProvider` and `useBalanceStore()`.
  - `useDisplayedBalance(accountId): { balance: string | null; asOf: string | null; status: "live" | "last-known" | "paused"; loading: boolean }`. Its fields match `BalanceCard`'s props.
  - `queryKeys.balance(accountId)` (`["balance", accountId]`) and `readQueryAccount(api, id)` (Q2).

- [ ] **Step 1: Write the failing instant tests**

Create `frontend/src/lib/instants.test.ts`:

```ts
// @vitest-environment node
import { expect, test } from "vitest";
import { compareInstants, instantToNanos } from "./instants";

test.each([
  ["2026-09-26T10:00:00Z", "2026-09-26T10:00:01Z", -1],
  ["2026-09-26T10:00:01Z", "2026-09-26T10:00:00Z", 1],
  ["2026-09-26T10:00:00.000Z", "2026-09-26T10:00:00Z", 0],
  ["2026-09-26T18:00:00+08:00", "2026-09-26T10:00:00Z", 0],
  // Python sends microseconds; Date.parse would drop the last three digits and call these equal.
  ["2026-09-26T10:00:00.123456+00:00", "2026-09-26T10:00:00.123457+00:00", -1],
])("compareInstants(%s, %s) is %s", (a, b, expected) => {
  expect(compareInstants(a, b)).toBe(expected);
});

test("a malformed timestamp throws instead of comparing as zero", () => {
  expect(() => instantToNanos("yesterday")).toThrow(RangeError);
  expect(() => instantToNanos("2026-09-26T10:00:00")).toThrow(RangeError);
});
```

Run: `npx vitest run src/lib/instants.test.ts`
Expected: FAIL, "Failed to resolve import ./instants".

- [ ] **Step 2: Write the instant helpers**

Create `frontend/src/lib/instants.ts`:

```ts
// ISO 8601 with an offset, as the API sends TIMESTAMPTZ (SCREENS.md 1.3), up to 9 fraction digits.
const ISO_INSTANT = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2})(?:\.(\d{1,9}))?(Z|[+-]\d{2}:\d{2})$/;

/**
 * Nanoseconds since the epoch as BigInt. Critical: keeps microseconds, which Date.parse drops,
 * so two writes in the same millisecond still order correctly for read-your-writes.
 */
export const instantToNanos = (iso: string): bigint => {
  const match = ISO_INSTANT.exec(iso);
  const seconds = match ? Date.parse(`${match[1] ?? ""}${match[3] ?? ""}`) : Number.NaN;
  if (!match || Number.isNaN(seconds)) throw new RangeError(`Not an ISO 8601 instant: "${iso}"`);
  return BigInt(seconds) * 1_000_000n + BigInt((match[2] ?? "").padEnd(9, "0"));
};

export const compareInstants = (a: string, b: string): -1 | 0 | 1 => {
  const left = instantToNanos(a);
  const right = instantToNanos(b);
  return left < right ? -1 : left > right ? 1 : 0;
};
```

Run: `npx vitest run src/lib/instants.test.ts`
Expected: PASS, 6 tests.

- [ ] **Step 3: Write the failing balance tests**

Create `frontend/src/app/balances.test.tsx`:

```tsx
import { useQueryClient } from "@tanstack/react-query";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { describe, expect, test, vi } from "vitest";
import { createMockDb } from "../mocks/db";
import { FIXTURE_IDS } from "../mocks/fixtures";
import { createHandlers, errorBody } from "../mocks/handlers";
import type { Scenario } from "../mocks/scenarios";
import { server, testApiClient } from "../test/server";
import { AppProviders } from "./AppProviders";
import { createBalanceStore, newerOf, useBalanceStore, useDisplayedBalance } from "./balances";

const T1 = "2026-09-26T10:00:00.000001Z";
const T2 = "2026-09-26T10:00:00.000002Z";

describe("newerOf (SCREENS.md 1.7.4)", () => {
  test("keeps the stored value when the read is older", () => {
    expect(newerOf({ balance: "1000.0000", updatedAt: T2 }, { balance: "1250.0000", updatedAt: T1 })).toEqual({ balance: "1000.0000", updatedAt: T2 });
  });

  test("takes a newer or equal read", () => {
    expect(newerOf({ balance: "1000.0000", updatedAt: T1 }, { balance: "900.0000", updatedAt: T2 }).balance).toBe("900.0000");
    expect(newerOf({ balance: "1000.0000", updatedAt: T1 }, { balance: "1000.0000", updatedAt: T1 }).updatedAt).toBe(T1);
  });

  test("takes the first value when nothing is stored", () => {
    expect(newerOf(undefined, { balance: "5.0000", updatedAt: T1 }).balance).toBe("5.0000");
  });

  test("a malformed timestamp is logged and the stored value kept", () => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => undefined);
    expect(newerOf({ balance: "1.0000", updatedAt: T1 }, { balance: "2.0000", updatedAt: "later" }).balance).toBe("1.0000");
    expect(logged).toHaveBeenCalled();
  });
});

test("the store notifies subscribers only on a change", () => {
  const store = createBalanceStore();
  const listener = vi.fn();
  store.subscribe(listener);
  store.record("a", { balance: "1.0000", updatedAt: T2 });
  store.record("a", { balance: "9.0000", updatedAt: T1 });
  expect(listener).toHaveBeenCalledTimes(1);
  expect(store.get("a")?.balance).toBe("1.0000");
});

// A probe that shows the displayed balance and exposes the store for the test.
let captured: ReturnType<typeof useBalanceStore> | null = null;
const Probe = () => {
  const shown = useDisplayedBalance(FIXTURE_IDS.aisyah);
  captured = useBalanceStore();
  const queryClient = useQueryClient();
  return (
    <div>
      <p data-testid="balance">{shown.loading ? "loading" : (shown.balance ?? "none")}</p>
      <p data-testid="status">{shown.status}</p>
      <button type="button" onClick={() => void queryClient.invalidateQueries({ queryKey: ["balance"] })}>
        refetch
      </button>
    </div>
  );
};

const renderProbe = (scenario: Scenario = "normal", overrides: Parameters<typeof server.use> = []) => {
  const db = createMockDb();
  server.use(...overrides, ...createHandlers(db, { scenario: () => scenario, slowMs: 20 }));
  render(
    <AppProviders client={testApiClient()} intervals={{ runStatusMs: 60_000, unreadMs: 60_000, statusMs: 60_000 }}>
      <Probe />
    </AppProviders>,
  );
  return db;
};

describe("useDisplayedBalance", () => {
  test("shows the Q2 balance as live", async () => {
    renderProbe();
    await waitFor(() => expect(screen.getByTestId("balance")).toHaveTextContent("1250.0000"));
    expect(screen.getByTestId("status")).toHaveTextContent("live");
  });

  test("a lagging Q2 cannot replace the balance from a write (replica-lag)", async () => {
    const db = renderProbe("replica-lag");
    await waitFor(() => expect(screen.getByTestId("balance")).toHaveTextContent("1250.0000"));
    const write = db.transfer({ id: "7f1c2b3a-4d5e-4f60-8a71-b2c3d4e5f607", from_account_id: FIXTURE_IDS.aisyah, to_account_id: FIXTURE_IDS.daniel, amount: "250.00" });
    if (!write.ok) throw new Error("setup transfer failed");
    act(() => captured?.record(FIXTURE_IDS.aisyah, { balance: write.body.from_balance_after, updatedAt: write.body.updated_at }));
    expect(screen.getByTestId("balance")).toHaveTextContent("1000.0000");
    fireEvent.click(screen.getByRole("button", { name: "refetch" }));
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(screen.getByTestId("balance")).toHaveTextContent("1000.0000");
  });

  test("a failed Q2 keeps the last known balance, marked last-known", async () => {
    let fail = false;
    renderProbe("normal", [
      http.get("*/api/query/accounts/:id", () => (fail ? HttpResponse.json(errorBody("DB_UNAVAILABLE", "down"), { status: 503 }) : undefined)),
    ]);
    await waitFor(() => expect(screen.getByTestId("balance")).toHaveTextContent("1250.0000"));
    fail = true;
    fireEvent.click(screen.getByRole("button", { name: "refetch" }));
    await waitFor(() => expect(screen.getByTestId("status")).toHaveTextContent("last-known"));
    expect(screen.getByTestId("balance")).toHaveTextContent("1250.0000");
  });

  test("a failed Q2 with nothing known shows no balance", async () => {
    renderProbe("normal", [http.get("*/api/query/accounts/:id", () => HttpResponse.json(errorBody("DB_UNAVAILABLE", "down"), { status: 503 }))]);
    await waitFor(() => expect(screen.getByTestId("balance")).toHaveTextContent("none"));
    expect(screen.getByTestId("status")).toHaveTextContent("live");
  });

  test("during a run the balance is paused and Q2 is not requested", async () => {
    renderProbe("run-active");
    await waitFor(() => expect(screen.getByTestId("status")).toHaveTextContent("paused"));
  });
});
```

A resolver that returns `undefined` falls through to the next handler, so the first override only fails once `fail` is set.

Run: `npx vitest run src/app/balances.test.tsx`
Expected: FAIL, "Failed to resolve import ./balances".

- [ ] **Step 4: Add Q2 and write the balance store**

Add to `queryKeys` in `frontend/src/app/queries.ts`:

```ts
  balance: (accountId: string) => ["balance", accountId] as const,
```

and append:

```ts
/** Q2 on the replica: the balance shown on Home and as the send helper (SCREENS.md 1.7). */
export const readQueryAccount = (api: ApiClient, id: string): Promise<Account> =>
  runRead({ method: "GET", path: `/api/query/accounts/${id}` }, () => api.GET("/api/query/accounts/{account_id}", { params: { path: { account_id: id } } }));
```

Create `frontend/src/app/balances.tsx`:

```tsx
import { createContext, useContext, useState, useSyncExternalStore, type ReactNode } from "react";
import { compareInstants } from "../lib/instants";
import { useApi } from "./ApiContext";
import { queryKeys, readQueryAccount } from "./queries";
import { useRunStatus } from "./runStatus";
import { useWalletQuery } from "./useWalletQuery";

export type KnownBalance = { balance: string; updatedAt: string };

/**
 * SCREENS.md 1.7.4: a read with an older updated_at than the stored one is ignored. Equal
 * times are the same committed state, so the newer arrival is fine.
 */
export const newerOf = (known: KnownBalance | undefined, candidate: KnownBalance): KnownBalance => {
  if (known === undefined) return candidate;
  try {
    return compareInstants(candidate.updatedAt, known.updatedAt) >= 0 ? candidate : known;
  } catch (error) {
    console.error("Read-your-writes: a balance had a malformed updated_at, so it was ignored", error);
    return known;
  }
};

/** The newest known { balance, updated_at } per account (SCREENS.md 1.7.1), from writes and reads alike. */
export const createBalanceStore = () => {
  const balances = new Map<string, KnownBalance>();
  const listeners = new Set<() => void>();
  return {
    get: (accountId: string): KnownBalance | undefined => balances.get(accountId),
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    record: (accountId: string, candidate: KnownBalance): void => {
      const current = balances.get(accountId);
      const next = newerOf(current, candidate);
      if (next === current) return;
      balances.set(accountId, next);
      listeners.forEach((listener) => listener());
    },
  };
};

export type BalanceStore = ReturnType<typeof createBalanceStore>;

const BalanceStoreContext = createContext<BalanceStore | null>(null);

export const BalanceStoreProvider = ({ children }: { children: ReactNode }) => {
  const [store] = useState(createBalanceStore);
  return <BalanceStoreContext.Provider value={store}>{children}</BalanceStoreContext.Provider>;
};

export const useBalanceStore = (): BalanceStore => {
  const store = useContext(BalanceStoreContext);
  if (!store) throw new Error("useBalanceStore needs AppProviders");
  return store;
};

export type DisplayedBalance = { balance: string | null; asOf: string | null; status: "live" | "last-known" | "paused"; loading: boolean };

/** Q2 filtered through the store, in the shape BalanceCard takes (SCREENS.md 4.1 states). */
export const useDisplayedBalance = (accountId: string): DisplayedBalance => {
  const api = useApi();
  const store = useBalanceStore();
  const { running } = useRunStatus();
  const query = useWalletQuery({
    queryKey: queryKeys.balance(accountId),
    queryFn: async () => {
      const account = await readQueryAccount(api, accountId);
      store.record(accountId, { balance: account.balance, updatedAt: account.updated_at });
      return account;
    },
  });
  const known = useSyncExternalStore(store.subscribe, () => store.get(accountId));
  const status = running ? "paused" : query.isError && known ? "last-known" : "live";
  return {
    balance: known?.balance ?? null,
    asOf: known?.updatedAt ?? null,
    status,
    loading: known === undefined && query.isPending,
  };
};
```

In `frontend/src/app/AppProviders.tsx`, import `BalanceStoreProvider` from `./balances` and wrap `children` inside `ActiveAccountProvider`:

```tsx
                <ActiveAccountProvider>
                  <BalanceStoreProvider>{children}</BalanceStoreProvider>
                </ActiveAccountProvider>
```

- [ ] **Step 5: Run the tests**

Run: `npx vitest run src/app/balances.test.tsx src/lib/instants.test.ts`
Expected: PASS: 5 `newerOf` and store tests, 5 hook tests, 6 instant tests.

- [ ] **Step 6: Run the suite and typecheck**

Run: `npm test && npm run typecheck`
Expected: all pass.

- [ ] **Step 7: Commit**

```bash
git add src/lib/instants.ts src/lib/instants.test.ts src/app/balances.tsx src/app/balances.test.tsx src/app/queries.ts src/app/AppProviders.tsx
git commit -m "phase-c/6: add the read-your-writes balance store

Co-Authored-By: Claude <claude@anthropic.com>"
```

---

### Task 7: Outcome state machine and session attempts (brief step 7)

**Files:**
- Modify: `frontend/src/lib/api.ts` (returned-ID match, T3 check), `frontend/src/components/failover/UnknownOutcome.tsx` (neutral default, disabled reason), `frontend/src/components/failover/DebugDetails.tsx` (label for the new kind)
- Create: `frontend/src/outcome/messages.ts`, `machine.ts`, `sessionAttempts.ts`, `useMoneyRequest.ts`, `OutcomePanel.tsx`
- Test: `frontend/src/lib/api.test.ts` (add), `frontend/src/components/failover/failover.test.tsx` (add), `frontend/src/outcome/machine.test.ts`, `sessionAttempts.test.ts`, `useMoneyRequest.test.tsx`, `OutcomePanel.test.tsx`
- Notes: CC-045 (deviation candidate) and CC-046 in `docs/dev-notes/checkpoint-c.md`; Current state lists CC-045 as an open review item

**Interfaces:**
- Consumes: `classify`, `runRequest`, `logRequest`, `isErrorEnvelope`, `RawResult`, `RequestDebug`, `ApiClient` (`src/lib/api.ts`); `readStorage`, `writeStorage` (Task 2); `useApi` (Task 4); `useFrozen`, `useFreezeReason` (Task 5); `DebugDetails` (Task 3); `AMOUNT_MESSAGES` (`src/lib/money.ts`); Phase B `InlineAlert`, `IdText`, `Button`, `UnknownOutcome`.
- Produces:
  - `ErrorKind` gains `"id_mismatch"`. `classify(result, options?: { expectedId?: string })`: a 200 or 201 is `sent` only when `body.id === expectedId`, whenever `expectedId` is given. `runRequest(meta: { method; path; transactionId?; expectedId? }, call)`.
  - `CheckOutcome = { state: "sent" } | { state: "not_sent" } | { state: "unknown"; status: number | null; kind: ErrorKind; code: ErrorCode | null }`, `classifyCheck(result: RawResult, id: string): CheckOutcome`, `runCheck(client: ApiClient, id: string): Promise<{ outcome: CheckOutcome; transaction: Transaction | undefined; debug: RequestDebug }>`, `Transaction` type.
  - `MoneyKind = "transfer" | "topup"`, `FieldName = "recipient" | "amount" | "reference"`, `Rejection = { field: FieldName | null; message: string }`, `Failure = { code: ErrorCode; title: string; message: string }`, `failureFor(kind, code)`, `rejectionFor(kind, code)`, `UNKNOWN_MESSAGE`, `STILL_UNREACHABLE`, `NOT_SENT_MESSAGE`, `SENT_TITLE` (`src/outcome/messages.ts`).
  - `OutcomeState<D, S>`, `OutcomeEvent<D, S>`, `initialOutcome<D, S>()`, `outcomeReducer<D, S>(state, event)` (`src/outcome/machine.ts`). Every state carries `carriedId: string | null`.
  - `SessionAttempt = { id; kind: MoneyKind; amount: string; counterpartyName: string | null; counterpartyId: string | null; reference: string | null; state: "failed" | "unknown" | "not_sent"; message: string; at: string }`, `SESSION_ATTEMPTS_KEY = "vl-session-attempts"`, `readAttempts(accountId)`, `upsertAttempt(accountId, attempt)`, `removeAttempt(accountId, id)`, `useSessionAttempts(accountId)`.
  - `useMoneyRequest<D, T, S>(config: MoneyRequestConfig<D, T, S>)` returning `{ state; review(draft: D); back(); send(); check(); edit(); reset() }`. `MoneyRequestConfig = { kind; accountId; submit(draft, id): Promise<RunResult<T>>; toSent(draft, data: T): S; fromTransaction(draft, transaction): S; describe(draft): AttemptDetails; onSent(sent: S): void }`.
  - `OutcomePanel<D, S>({ kind, state, onCheck, onReset, onSendAgain, renderSent })` (renders `sent`, `failed`, `unknown`, `checking`, `not_sent`) and `RejectedNote({ rejection, debug })`.

- [ ] **Step 1: Log the write-path change and the outcome decisions**

Append to `docs/dev-notes/checkpoint-c.md`:

```markdown
### CC-045 · Deviation candidate · Phase C · 2026-09-26
- **What:** On T1, T2 and A1, a 200 or 201 counts as `sent` only when the returned `id` equals the ID the UI sent. Any other success body is `unknown` with the new error kind `id_mismatch`, and "Check status" resolves it through T3. The same rule applies to the T3 check: a 200 is `sent` only for the ID asked about.
- **Why:** CC-040 item (1), approved at Checkpoint B. It is on the write path, so rule 8 of the brief requires this entry. It changes only how the UI classifies a response. What is sent, when, and how often are unchanged: no extra request, no retry and no timeout change.
- **Alternatives:** Keep "any JSON object is sent" (rejected at Checkpoint B).
- **Affects:** `frontend/src/lib/api.ts` (`classify`, `classifyCheck`, `runRequest`, `runCheck`)
- **Needs review:** Yes

### CC-046 · Decision · Phase C · 2026-09-26
- **What:** Outcome details SCREENS.md 2 leaves open. (1) Once a check returns "Not sent", the transfer ID is carried: every later attempt from the same form reuses it, even after "Edit details", until the attempt is sent or fails with 409. A late commit of the first attempt then meets the idempotency rule instead of paying twice. (2) A "Not sent" attempt stays in the session list with that status, so a reload still shows what happened. It leaves the list only when an attempt with that ID is sent. (3) Top-ups use the same copy with their own nouns: "Top-up failed. No money moved.", and 409 reads "This top-up ID was already used for a different top-up. Start a new top-up." (4) The default unknown text is cause-neutral (CC-040 item 4): "The service didn't confirm this request, so money may or may not have moved. Check status before sending again." (5) A second click on Send while a request is in flight sends nothing: the request already carries the same ID.
- **Why:** SCREENS.md 2.1 point 3 requires that "a late commit of the first attempt cannot cause a double payment", which only holds if an edited resend keeps the ID. The other points fill copy and list gaps.
- **Alternatives:** A fresh ID after "Edit details" (rejected: a late first commit plus the edited resend would pay twice).
- **Affects:** `frontend/src/outcome/*`, `frontend/src/components/failover/UnknownOutcome.tsx`
- **Needs review:** No
```

In `docs/dev-notes/IMPLEMENTATION_NOTES.md`, set `- Open review items: CC-045`.

- [ ] **Step 2: Write the failing API tests**

Add to `frontend/src/lib/api.test.ts` (extend the import from `./api` with `classifyCheck` and `runCheck`):

```ts
describe("the returned ID must match the ID sent (CC-040, CC-045)", () => {
  const sentId = "0b6f6b8e-6a4e-4a5b-9d51-3a2d7f6e1c20";

  test.each([201, 200])("%s with the same id is sent", (status) => {
    expect(classify(response(status, { id: sentId }), { expectedId: sentId })).toEqual({ state: "sent", status });
  });

  test.each([
    [{ id: "11111111-1111-4111-8111-111111111111" }],
    [{}],
    [{ id: null }],
  ])("201 with %j is unknown with kind id_mismatch", (body) => {
    expect(classify(response(201, body), { expectedId: sentId })).toEqual({ state: "unknown", status: 201, kind: "id_mismatch", code: null });
  });

  test("runRequest passes expectedId to classify", async () => {
    const client = createApiClient({ baseUrl: "http://test", fetch: async () => json(201, { id: "11111111-1111-4111-8111-111111111111" }) });
    const result = await runRequest({ method: "POST", path: "/api/transfers", transactionId: sentId, expectedId: sentId }, () =>
      client.POST("/api/transfers", { body: { ...transferBody, id: sentId } }),
    );
    expect(result.outcome).toMatchObject({ state: "unknown", kind: "id_mismatch" });
    expect(result.data).toBeUndefined();
    expect(result.debug.kind).toBe("id_mismatch");
  });
});

describe("classifyCheck: T3 for Check status (SCREENS.md 2.1)", () => {
  const id = "0b6f6b8e-6a4e-4a5b-9d51-3a2d7f6e1c20";

  test("200 for this ID is sent", () => {
    expect(classifyCheck(response(200, { id }), id)).toEqual({ state: "sent" });
  });

  test("404 TRANSACTION_NOT_FOUND is not_sent", () => {
    expect(classifyCheck(response(404, envelope("TRANSACTION_NOT_FOUND")), id)).toEqual({ state: "not_sent" });
  });

  test.each([
    [response(200, { id: "11111111-1111-4111-8111-111111111111" }), "id_mismatch"],
    [response(404, { detail: "Not Found" }), "unparseable"],
    [response(404, envelope("ACCOUNT_NOT_FOUND")), "envelope"],
    [response(503, envelope("DB_UNAVAILABLE")), "envelope"],
    [{ kind: "thrown", error: new DOMException("t", "TimeoutError") } as RawResult, "timeout"],
    [{ kind: "thrown", error: new TypeError("fetch failed") } as RawResult, "network"],
  ])("%j stays unknown (%s)", (result, kind) => {
    expect(classifyCheck(result, id)).toMatchObject({ state: "unknown", kind });
  });

  test("runCheck asks T3 on the primary and returns the transaction when sent", async () => {
    const seen: string[] = [];
    const client = createApiClient({
      baseUrl: "http://test",
      fetch: async (request) => {
        seen.push(new URL(request.url).pathname);
        return json(200, { id });
      },
    });
    const result = await runCheck(client, id);
    expect(seen).toEqual([`/api/transactions/${id}`]);
    expect(result.outcome).toEqual({ state: "sent" });
    expect(result.transaction).toEqual({ id });
    expect(result.debug).toMatchObject({ method: "GET", status: 200, transactionId: id, kind: null });
  });
});
```

Run: `npx vitest run src/lib/api.test.ts`
Expected: FAIL: `classifyCheck` and `runCheck` are not exported, and `classify` ignores `expectedId`.

- [ ] **Step 3: Implement the ID match and the T3 check**

In `frontend/src/lib/api.ts`:

1. Change `ErrorKind` to:

```ts
export type ErrorKind = "timeout" | "network" | "envelope" | "unparseable" | "id_mismatch";
```

2. Add below `ErrorEnvelope`:

```ts
export type Transaction = components["schemas"]["Transaction"];
```

3. Replace the whole `classify` function with:

```ts
const bodyId = (body: unknown): unknown => (typeof body === "object" && body !== null && "id" in body ? body.id : undefined);

/**
 * Turns any result into an outcome state (SCREENS.md 2.2). Identical in dev and prod.
 * Critical: a missing or unreadable response is "unknown", never "failed". The connection
 * can drop after the server committed, so no response never means no money moved. With
 * expectedId, a success body for a different ID is not proof either (CC-045).
 */
export const classify = (result: RawResult, options: { expectedId?: string } = {}): Outcome => {
  if (result.kind === "thrown") {
    const name = errorName(result.error);
    const kind: ErrorKind =
      name === "TimeoutError" || name === "AbortError" ? "timeout" : name === "SyntaxError" ? "unparseable" : "network";
    return { state: "unknown", status: null, kind, code: null };
  }
  const { status, body } = result;
  if (status === 200 || status === 201) {
    if (typeof body !== "object" || body === null) return { state: "unknown", status, kind: "unparseable", code: null };
    if (options.expectedId !== undefined && bodyId(body) !== options.expectedId) return { state: "unknown", status, kind: "id_mismatch", code: null };
    return { state: "sent", status };
  }
  if (!isErrorEnvelope(body)) return { state: "unknown", status, kind: "unparseable", code: null };
  const code = body.error.code;
  if (REJECTED[status]?.includes(code)) return { state: "rejected", status, code, envelope: body };
  if (FAILED[status]?.includes(code)) return { state: "failed", status, code, envelope: body };
  return { state: "unknown", status, kind: "envelope", code };
};
```

4. Replace `runRequest` (and its `FetchResult` type, if declared just above it) with:

```ts
type FetchResult<T> = { data?: T; error?: unknown; response: Response };
type Execution<T> = { raw: RawResult; data: T | undefined; startedAt: Date; start: number };
type RequestMeta = { method: string; path: string; transactionId?: string; expectedId?: string };

/** Runs a call once and captures the raw result. Never throws. */
const execute = async <T>(call: () => Promise<FetchResult<T>>): Promise<Execution<T>> => {
  const startedAt = new Date();
  const start = performance.now();
  try {
    const result = await call();
    return { raw: { kind: "response", status: result.response.status, body: result.error ?? result.data }, data: result.data, startedAt, start };
  } catch (error) {
    return { raw: { kind: "thrown", error }, data: undefined, startedAt, start };
  }
};

const debugFor = <T>(meta: RequestMeta, run: Execution<T>, status: number | null, kind: ErrorKind | null, code: ErrorCode | null): RequestDebug => ({
  method: meta.method,
  path: meta.path,
  status,
  kind,
  code,
  requestId: run.raw.kind === "response" && isErrorEnvelope(run.raw.body) ? run.raw.body.error.request_id : null,
  transactionId: meta.transactionId ?? null,
  elapsedMs: Math.round(performance.now() - run.start),
  startedAtUtc: run.startedAt.toISOString(),
});

/** Runs one write, classifies it and records the debug fields of SCREENS.md 2.3. */
export const runRequest = async <T>(
  meta: RequestMeta,
  call: () => Promise<FetchResult<T>>,
): Promise<{ outcome: Outcome; data: T | undefined; debug: RequestDebug }> => {
  const run = await execute(call);
  const outcome = classify(run.raw, { expectedId: meta.expectedId });
  const debug = debugFor(
    meta,
    run,
    outcome.status,
    outcome.state === "unknown" ? outcome.kind : outcome.state === "sent" ? null : "envelope",
    outcome.state === "sent" ? null : outcome.code,
  );
  logRequest(debug);
  return { outcome, data: outcome.state === "sent" ? run.data : undefined, debug };
};

export type CheckOutcome = { state: "sent" } | { state: "not_sent" } | { state: "unknown"; status: number | null; kind: ErrorKind; code: ErrorCode | null };

/**
 * "Check status" (SCREENS.md 2.1): T3 on the primary. Only a 404 TRANSACTION_NOT_FOUND means
 * not sent; only a 200 for this exact ID means sent. Everything else stays unknown.
 */
export const classifyCheck = (result: RawResult, id: string): CheckOutcome => {
  if (result.kind === "thrown") {
    const outcome = classify(result);
    return outcome.state === "unknown" ? outcome : { state: "unknown", status: null, kind: "network", code: null };
  }
  const { status, body } = result;
  if (status === 200) {
    if (typeof body === "object" && body !== null && bodyId(body) === id) return { state: "sent" };
    return { state: "unknown", status, kind: typeof body === "object" && body !== null ? "id_mismatch" : "unparseable", code: null };
  }
  if (!isErrorEnvelope(body)) return { state: "unknown", status, kind: "unparseable", code: null };
  if (status === 404 && body.error.code === "TRANSACTION_NOT_FOUND") return { state: "not_sent" };
  return { state: "unknown", status, kind: "envelope", code: body.error.code };
};

/** Runs the T3 check once. Manual only: nothing polls T3 (SCREENS.md 2.1.5). */
export const runCheck = async (
  client: ApiClient,
  id: string,
): Promise<{ outcome: CheckOutcome; transaction: Transaction | undefined; debug: RequestDebug }> => {
  const meta: RequestMeta = { method: "GET", path: `/api/transactions/${id}`, transactionId: id };
  const run = await execute(() => client.GET("/api/transactions/{transaction_id}", { params: { path: { transaction_id: id } } }));
  const outcome = classifyCheck(run.raw, id);
  const status = run.raw.kind === "response" ? run.raw.status : null;
  const debug = debugFor(meta, run, status, outcome.state === "unknown" ? outcome.kind : null, outcome.state === "unknown" ? outcome.code : null);
  logRequest(debug);
  return { outcome, transaction: outcome.state === "sent" ? run.data : undefined, debug };
};
```

5. In `frontend/src/components/failover/DebugDetails.tsx`, add the new kind to `KIND_LABEL`:

```ts
  id_mismatch: "response ID did not match",
```

Run: `npx vitest run src/lib/api.test.ts src/components/failover`
Expected: PASS, the Phase B API tests plus the new ones.

- [ ] **Step 4: Write the failing machine and message tests**

Create `frontend/src/outcome/machine.test.ts`:

```ts
// @vitest-environment node
import { describe, expect, test } from "vitest";
import type { RequestDebug } from "../lib/api";
import { initialOutcome, outcomeReducer, type OutcomeEvent, type OutcomeState } from "./machine";
import { failureFor, rejectionFor, STILL_UNREACHABLE } from "./messages";

type Draft = { amount: string };
type Sent = { balance: string };
type State = OutcomeState<Draft, Sent>;
type Event = OutcomeEvent<Draft, Sent>;

const debug: RequestDebug = { method: "POST", path: "/api/transfers", status: null, kind: "timeout", code: null, requestId: null, transactionId: "id-1", elapsedMs: 5000, startedAtUtc: "t" };
const draft: Draft = { amount: "250.00" };
const run = (events: Event[], from: State = initialOutcome<Draft, Sent>()): State => events.reduce(outcomeReducer<Draft, Sent>, from);
const review = (newId = "id-1"): Event => ({ type: "review", draft, newId });
const toUnknown = [review(), { type: "submit" }, { type: "unknown", debug }] as Event[];

describe("every transition in SCREENS.md 2.1", () => {
  test("editing -> reviewing with a new ID, generated when the dialog opens", () => {
    expect(run([review("id-1")])).toMatchObject({ status: "reviewing", id: "id-1", draft });
  });

  test("reviewing -> editing on Back", () => {
    expect(run([review(), { type: "back" }])).toEqual({ status: "editing", carriedId: null });
  });

  test("reviewing -> submitting", () => {
    expect(run([review(), { type: "submit" }])).toMatchObject({ status: "submitting", id: "id-1" });
  });

  test("submitting -> sent", () => {
    expect(run([review(), { type: "submit" }, { type: "sent", sent: { balance: "1000.0000" } }])).toMatchObject({ status: "sent", sent: { balance: "1000.0000" } });
  });

  test("submitting -> rejected, then editing on the next edit", () => {
    const rejected = run([review(), { type: "submit" }, { type: "rejected", rejection: rejectionFor("transfer", "INSUFFICIENT_FUNDS"), debug }]);
    expect(rejected).toMatchObject({ status: "rejected", rejection: { field: "amount" } });
    expect(run([{ type: "edit" }], rejected)).toMatchObject({ status: "editing" });
  });

  test("submitting -> failed", () => {
    expect(run([review(), { type: "submit" }, { type: "failed", failure: failureFor("transfer", "DB_UNAVAILABLE"), debug }])).toMatchObject({
      status: "failed",
      failure: { title: "Transfer failed", message: "No money moved." },
    });
  });

  test("submitting -> unknown -> checking", () => {
    expect(run(toUnknown)).toMatchObject({ status: "unknown", message: null });
    expect(run([...toUnknown, { type: "check" }])).toMatchObject({ status: "checking", id: "id-1" });
  });

  test("checking -> sent", () => {
    expect(run([...toUnknown, { type: "check" }, { type: "check_sent", sent: { balance: "1000.0000" } }])).toMatchObject({ status: "sent", carriedId: null });
  });

  test("checking -> not_sent carries the ID", () => {
    expect(run([...toUnknown, { type: "check" }, { type: "check_not_sent" }])).toMatchObject({ status: "not_sent", id: "id-1", carriedId: "id-1" });
  });

  test("checking -> unknown says the service is still unreachable", () => {
    expect(run([...toUnknown, { type: "check" }, { type: "check_unknown", debug }])).toMatchObject({ status: "unknown", message: STILL_UNREACHABLE });
  });
});

describe("the transfer ID", () => {
  const notSent = run([...toUnknown, { type: "check" }, { type: "check_not_sent" }]);

  test("sending again after not_sent reuses the same ID (SCREENS.md 2.1.3)", () => {
    expect(run([review("id-2")], notSent)).toMatchObject({ status: "reviewing", id: "id-1" });
  });

  test("the carried ID survives Edit details, Back and a rejection", () => {
    const edited = run([{ type: "reset" }, review("id-2"), { type: "back" }, review("id-3")], notSent);
    expect(edited).toMatchObject({ status: "reviewing", id: "id-1" });
    const rejected = run([{ type: "submit" }, { type: "rejected", rejection: rejectionFor("transfer", "SAME_ACCOUNT"), debug }, review("id-4")], edited);
    expect(rejected).toMatchObject({ id: "id-1" });
  });

  test("a sent attempt clears the carried ID, so the next transfer is new", () => {
    const sent = run([review("id-9"), { type: "submit" }, { type: "sent", sent: { balance: "1.0000" } }, { type: "reset" }, review("id-10")], notSent);
    expect(sent).toMatchObject({ id: "id-10" });
  });

  test("a 409 conflict clears the carried ID; a 503 keeps it", () => {
    const conflict = run([review(), { type: "submit" }, { type: "failed", failure: failureFor("transfer", "IDEMPOTENCY_CONFLICT"), debug }, { type: "reset" }, review("id-11")], notSent);
    expect(conflict).toMatchObject({ id: "id-11" });
    const down = run([review(), { type: "submit" }, { type: "failed", failure: failureFor("transfer", "DB_UNAVAILABLE"), debug }, { type: "reset" }, review("id-12")], notSent);
    expect(down).toMatchObject({ id: "id-1" });
  });

  test("without a carried ID, each review gets the new ID", () => {
    expect(run([review("id-1"), { type: "back" }, review("id-2")])).toMatchObject({ id: "id-2" });
  });
});

describe("events that do not apply are ignored", () => {
  test.each<[string, Event[], Event]>([
    ["a second submit while submitting (double click)", [review(), { type: "submit" }], { type: "submit" }],
    ["submit while editing", [], { type: "submit" }],
    ["check while submitting", [review(), { type: "submit" }], { type: "check" }],
    ["a result while reviewing", [review()], { type: "unknown", debug }],
    ["review while unknown: no Send again before a check", toUnknown, review("id-2")],
    ["reset while unknown", toUnknown, { type: "reset" }],
  ])("%s", (_name, before, event) => {
    const state = run(before);
    expect(outcomeReducer(state, event)).toBe(state);
  });
});

describe("messages", () => {
  test("failed copy follows SCREENS.md 2.2", () => {
    expect(failureFor("transfer", "IDEMPOTENCY_CONFLICT").message).toBe("This transfer ID was already used for a different payment. Start a new transfer.");
    expect(failureFor("transfer", "UPSTREAM_UNAVAILABLE")).toMatchObject({ title: "Transfer failed", message: "No money moved. The account check couldn't run." });
    expect(failureFor("topup", "DB_UNAVAILABLE")).toMatchObject({ title: "Top-up failed", message: "No money moved." });
  });

  test("rejections point at the field that caused them", () => {
    expect(rejectionFor("transfer", "INSUFFICIENT_FUNDS").field).toBe("amount");
    expect(rejectionFor("transfer", "SAME_ACCOUNT").field).toBe("recipient");
    expect(rejectionFor("transfer", "ACCOUNT_NOT_FOUND").field).toBe("recipient");
    expect(rejectionFor("topup", "ACCOUNT_NOT_FOUND").field).toBeNull();
    expect(rejectionFor("transfer", "VALIDATION_ERROR").field).toBeNull();
  });
});
```

Run: `npx vitest run src/outcome/machine.test.ts`
Expected: FAIL, "Failed to resolve import ./machine".

- [ ] **Step 5: Write the messages and the machine**

Create `frontend/src/outcome/messages.ts`:

```ts
import type { ErrorCode } from "../lib/api";
import { AMOUNT_MESSAGES } from "../lib/money";

export type MoneyKind = "transfer" | "topup";
export type FieldName = "recipient" | "amount" | "reference";
export type Rejection = { field: FieldName | null; message: string };
export type Failure = { code: ErrorCode; title: string; message: string };

const NOUN: Record<MoneyKind, string> = { transfer: "Transfer", topup: "Top-up" };

export const SENT_TITLE: Record<MoneyKind, string> = { transfer: "Transfer sent", topup: "Top-up added" };

/** Cause-neutral (CC-040 item 4): the same text fits a timeout, a dropped connection and a bad body. */
export const UNKNOWN_MESSAGE = "The service didn't confirm this request, so money may or may not have moved. Check status before sending again.";

/** SCREENS.md 2.1.4: T3 itself failed. */
export const STILL_UNREACHABLE = "Still can't reach the service. Check again in a moment.";

export const NOT_SENT_MESSAGE: Record<MoneyKind, string> = {
  transfer: "The service has no record of this transfer, so no money moved. You can send it again.",
  topup: "The service has no record of this top-up, so no money moved. You can top up again.",
};

/** SCREENS.md 2.2, failed rows. "No money moved" because the server said so for certain. */
export const failureFor = (kind: MoneyKind, code: ErrorCode): Failure => {
  const title = `${NOUN[kind]} failed`;
  if (code === "IDEMPOTENCY_CONFLICT") {
    const message =
      kind === "transfer"
        ? "This transfer ID was already used for a different payment. Start a new transfer."
        : "This top-up ID was already used for a different top-up. Start a new top-up.";
    return { code, title, message };
  }
  if (code === "UPSTREAM_UNAVAILABLE") return { code, title, message: "No money moved. The account check couldn't run." };
  return { code, title, message: "No money moved." };
};

/** SCREENS.md 2.2, rejected rows: errors land on the field that caused them. */
export const rejectionFor = (kind: MoneyKind, code: ErrorCode): Rejection => {
  switch (code) {
    case "INSUFFICIENT_FUNDS":
      return { field: "amount", message: AMOUNT_MESSAGES.over_balance };
    case "SAME_ACCOUNT":
      return { field: "recipient", message: "You can't send money to the account it comes from. Choose another recipient." };
    case "CURRENCY_MISMATCH":
      return { field: "recipient", message: "This account uses a different currency. Choose an account that uses RM." };
    case "ACCOUNT_NOT_FOUND":
      return kind === "transfer"
        ? { field: "recipient", message: "No account with that ID. Check the ID and choose again." }
        : { field: null, message: "This account no longer exists. Pick another account." };
    default:
      return { field: null, message: "The service didn't accept these details. Check them and review again." };
  }
};
```

Create `frontend/src/outcome/machine.ts`:

```ts
import type { RequestDebug } from "../lib/api";
import { STILL_UNREACHABLE, type Failure, type Rejection } from "./messages";

/**
 * SCREENS.md 2.1, shared by /send and /topup:
 *   editing -> reviewing -> submitting -> sent | rejected | failed | unknown
 *   unknown -> checking -> sent | not_sent | unknown
 * carriedId: after "Not sent", every later attempt reuses that ID (CC-046).
 */
type Carried = { carriedId: string | null };
export type OutcomeState<D, S> =
  | ({ status: "editing" } & Carried)
  | ({ status: "reviewing"; draft: D; id: string } & Carried)
  | ({ status: "submitting"; draft: D; id: string } & Carried)
  | ({ status: "sent"; draft: D; id: string; sent: S } & Carried)
  | ({ status: "rejected"; draft: D; id: string; rejection: Rejection; debug: RequestDebug } & Carried)
  | ({ status: "failed"; draft: D; id: string; failure: Failure; debug: RequestDebug } & Carried)
  | ({ status: "unknown"; draft: D; id: string; debug: RequestDebug; message: string | null } & Carried)
  | ({ status: "checking"; draft: D; id: string; debug: RequestDebug } & Carried)
  | ({ status: "not_sent"; draft: D; id: string } & Carried);

export type OutcomeEvent<D, S> =
  | { type: "review"; draft: D; newId: string }
  | { type: "back" }
  | { type: "submit" }
  | { type: "sent"; sent: S }
  | { type: "rejected"; rejection: Rejection; debug: RequestDebug }
  | { type: "failed"; failure: Failure; debug: RequestDebug }
  | { type: "unknown"; debug: RequestDebug }
  | { type: "check" }
  | { type: "check_sent"; sent: S }
  | { type: "check_not_sent" }
  | { type: "check_unknown"; debug: RequestDebug }
  | { type: "edit" }
  | { type: "reset" };

export const initialOutcome = <D, S>(): OutcomeState<D, S> => ({ status: "editing", carriedId: null });

/** Pure. An event that does not apply to the current state returns the same state object. */
export const outcomeReducer = <D, S>(state: OutcomeState<D, S>, event: OutcomeEvent<D, S>): OutcomeState<D, S> => {
  switch (event.type) {
    case "review":
      // The ID is generated when the dialog opens (SCREENS.md 2.1.1), unless one is carried.
      if (state.status === "editing" || state.status === "rejected") {
        return { status: "reviewing", draft: event.draft, id: state.carriedId ?? event.newId, carriedId: state.carriedId };
      }
      if (state.status === "not_sent") return { status: "reviewing", draft: event.draft, id: state.id, carriedId: state.id };
      return state;
    case "back":
      return state.status === "reviewing" ? { status: "editing", carriedId: state.carriedId } : state;
    case "submit":
      return state.status === "reviewing" ? { status: "submitting", draft: state.draft, id: state.id, carriedId: state.carriedId } : state;
    case "sent":
      return state.status === "submitting" ? { status: "sent", draft: state.draft, id: state.id, sent: event.sent, carriedId: null } : state;
    case "rejected":
      return state.status === "submitting"
        ? { status: "rejected", draft: state.draft, id: state.id, rejection: event.rejection, debug: event.debug, carriedId: state.carriedId }
        : state;
    case "failed":
      if (state.status !== "submitting") return state;
      // A 409 means this ID is already committed with another payload: carrying it is pointless.
      return {
        status: "failed",
        draft: state.draft,
        id: state.id,
        failure: event.failure,
        debug: event.debug,
        carriedId: event.failure.code === "IDEMPOTENCY_CONFLICT" ? null : state.carriedId,
      };
    case "unknown":
      return state.status === "submitting"
        ? { status: "unknown", draft: state.draft, id: state.id, debug: event.debug, message: null, carriedId: state.carriedId }
        : state;
    case "check":
      return state.status === "unknown" ? { status: "checking", draft: state.draft, id: state.id, debug: state.debug, carriedId: state.carriedId } : state;
    case "check_sent":
      return state.status === "checking" ? { status: "sent", draft: state.draft, id: state.id, sent: event.sent, carriedId: null } : state;
    case "check_not_sent":
      return state.status === "checking" ? { status: "not_sent", draft: state.draft, id: state.id, carriedId: state.id } : state;
    case "check_unknown":
      return state.status === "checking"
        ? { status: "unknown", draft: state.draft, id: state.id, debug: event.debug, message: STILL_UNREACHABLE, carriedId: state.carriedId }
        : state;
    case "edit":
      return state.status === "rejected" ? { status: "editing", carriedId: state.carriedId } : state;
    case "reset":
      return state.status === "sent" || state.status === "failed" || state.status === "not_sent" ? { status: "editing", carriedId: state.carriedId } : state;
  }
};
```

Run: `npx vitest run src/outcome/machine.test.ts`
Expected: PASS, 23 tests.

- [ ] **Step 6: Write the failing session attempt tests, then the store**

Create `frontend/src/outcome/sessionAttempts.test.ts`:

```ts
import { expect, test, vi } from "vitest";
import { readAttempts, removeAttempt, SESSION_ATTEMPTS_KEY, upsertAttempt, type SessionAttempt } from "./sessionAttempts";

const attempt = (id: string, state: SessionAttempt["state"] = "unknown"): SessionAttempt => ({
  id,
  kind: "transfer",
  amount: "250.00",
  counterpartyName: "Daniel Tan",
  counterpartyId: "9e2d7a14-3c85-4f06-b1a7-52c8e0f4d913",
  reference: null,
  state,
  message: "m",
  at: "2026-09-26T10:00:00.000Z",
});

test("attempts are kept per account in sessionStorage, newest first", () => {
  upsertAttempt("a", attempt("1"));
  upsertAttempt("a", attempt("2", "failed"));
  upsertAttempt("b", attempt("3"));
  expect(readAttempts("a").map((item) => item.id)).toEqual(["2", "1"]);
  expect(readAttempts("b").map((item) => item.id)).toEqual(["3"]);
  expect(window.sessionStorage.getItem(SESSION_ATTEMPTS_KEY)).toContain('"2"');
});

test("upsert replaces an attempt with the same ID in place", () => {
  upsertAttempt("a", attempt("1"));
  upsertAttempt("a", attempt("2"));
  upsertAttempt("a", attempt("1", "not_sent"));
  expect(readAttempts("a").map((item) => [item.id, item.state])).toEqual([
    ["2", "unknown"],
    ["1", "not_sent"],
  ]);
});

test("remove drops one attempt", () => {
  upsertAttempt("a", attempt("1"));
  upsertAttempt("a", attempt("2"));
  removeAttempt("a", "1");
  expect(readAttempts("a").map((item) => item.id)).toEqual(["2"]);
});

test("the same snapshot object is returned until storage changes (useSyncExternalStore needs this)", () => {
  upsertAttempt("a", attempt("1"));
  expect(readAttempts("a")).toBe(readAttempts("a"));
  expect(readAttempts("nobody")).toBe(readAttempts("nobody"));
});

test("junk in storage reads as empty with a warning, never a crash", () => {
  const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
  window.sessionStorage.setItem(SESSION_ATTEMPTS_KEY, "{not json");
  expect(readAttempts("a")).toEqual([]);
  window.sessionStorage.setItem(SESSION_ATTEMPTS_KEY, JSON.stringify({ a: [attempt("1"), { id: 5 }], b: "nope" }));
  expect(readAttempts("a").map((item) => item.id)).toEqual(["1"]);
  expect(readAttempts("b")).toEqual([]);
  expect(warn).toHaveBeenCalled();
});
```

Run: `npx vitest run src/outcome/sessionAttempts.test.ts`
Expected: FAIL, "Failed to resolve import ./sessionAttempts".

Create `frontend/src/outcome/sessionAttempts.ts`:

```ts
import { useSyncExternalStore } from "react";
import { readStorage, writeStorage } from "../lib/storage";
import type { MoneyKind } from "./messages";

/** SCREENS.md 2.4: failed and unknown attempts, per active account, for this browser session. */
export type SessionAttempt = {
  id: string;
  kind: MoneyKind;
  amount: string;
  counterpartyName: string | null;
  counterpartyId: string | null;
  reference: string | null;
  state: "failed" | "unknown" | "not_sent";
  message: string;
  at: string;
};

export const SESSION_ATTEMPTS_KEY = "vl-session-attempts";

type Stored = Record<string, SessionAttempt[]>;
const EMPTY: SessionAttempt[] = [];
const listeners = new Set<() => void>();
let cache: { raw: string | null; parsed: Stored } = { raw: null, parsed: {} };

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
const isNullableString = (value: unknown) => value === null || typeof value === "string";
const isAttempt = (value: unknown): value is SessionAttempt =>
  isRecord(value) &&
  typeof value.id === "string" &&
  (value.kind === "transfer" || value.kind === "topup") &&
  typeof value.amount === "string" &&
  isNullableString(value.counterpartyName) &&
  isNullableString(value.counterpartyId) &&
  isNullableString(value.reference) &&
  (value.state === "failed" || value.state === "unknown" || value.state === "not_sent") &&
  typeof value.message === "string" &&
  typeof value.at === "string";

/** Parses once per stored string, so repeated reads return the same arrays. */
const load = (): Stored => {
  const raw = readStorage("session", SESSION_ATTEMPTS_KEY);
  if (raw === cache.raw) return cache.parsed;
  const parsed: Stored = {};
  if (raw !== null) {
    try {
      const value: unknown = JSON.parse(raw);
      if (!isRecord(value)) throw new Error("not an object");
      for (const [accountId, list] of Object.entries(value)) {
        if (!Array.isArray(list)) {
          console.warn(`Session attempts: ignoring a malformed list for ${accountId}`);
          continue;
        }
        const valid = list.filter(isAttempt);
        if (valid.length !== list.length) console.warn(`Session attempts: ignoring ${list.length - valid.length} malformed entries`);
        parsed[accountId] = valid;
      }
    } catch (error) {
      console.warn("Session attempts: the stored value is unreadable, starting empty", error);
    }
  }
  cache = { raw, parsed };
  return parsed;
};

const save = (next: Stored): void => {
  writeStorage("session", SESSION_ATTEMPTS_KEY, JSON.stringify(next));
  listeners.forEach((listener) => listener());
};

export const readAttempts = (accountId: string): SessionAttempt[] => load()[accountId] ?? EMPTY;

/** Adds the attempt at the top, or replaces the one with the same ID where it is. */
export const upsertAttempt = (accountId: string, attempt: SessionAttempt): void => {
  const all = load();
  const list = all[accountId] ?? EMPTY;
  const next = list.some((item) => item.id === attempt.id) ? list.map((item) => (item.id === attempt.id ? attempt : item)) : [attempt, ...list];
  save({ ...all, [accountId]: next });
};

export const removeAttempt = (accountId: string, id: string): void => {
  const all = load();
  const list = all[accountId] ?? EMPTY;
  if (!list.some((item) => item.id === id)) return;
  save({ ...all, [accountId]: list.filter((item) => item.id !== id) });
};

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

export const useSessionAttempts = (accountId: string): SessionAttempt[] => useSyncExternalStore(subscribe, () => readAttempts(accountId));
```

Run: `npx vitest run src/outcome/sessionAttempts.test.ts`
Expected: PASS, 5 tests.

- [ ] **Step 7: Write the failing hook and panel tests**

Create `frontend/src/outcome/useMoneyRequest.test.tsx`:

```tsx
import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { expect, test, vi } from "vitest";
import { AppProviders } from "../app/AppProviders";
import { useFrozen } from "../app/runStatus";
import { runRequest, type Transaction } from "../lib/api";
import { createMockDb } from "../mocks/db";
import { FIXTURE_IDS } from "../mocks/fixtures";
import { createHandlers } from "../mocks/handlers";
import type { Scenario } from "../mocks/scenarios";
import { server, testApiClient } from "../test/server";
import { readAttempts } from "./sessionAttempts";
import { useMoneyRequest } from "./useMoneyRequest";

type Draft = { amount: string };
type Sent = { balance: string | null };

const setup = (scenario: Scenario = "normal") => {
  let current = scenario;
  const db = createMockDb();
  server.use(...createHandlers(db, { scenario: () => current, slowMs: 20 }));
  const client = testApiClient();
  const onSent = vi.fn();
  const submit = vi.fn((draft: Draft, id: string) =>
    runRequest({ method: "POST", path: "/api/transfers", transactionId: id, expectedId: id }, () =>
      client.POST("/api/transfers", { body: { id, from_account_id: FIXTURE_IDS.aisyah, to_account_id: FIXTURE_IDS.daniel, amount: draft.amount } }),
    ),
  );
  const wrapper = ({ children }: { children: ReactNode }) => (
    <AppProviders client={client} intervals={{ runStatusMs: 60_000, unreadMs: 60_000, statusMs: 60_000 }}>
      {children}
    </AppProviders>
  );
  const hook = renderHook(
    () => ({
      frozen: useFrozen(),
      money: useMoneyRequest<Draft, { from_balance_after: string }, Sent>({
        kind: "transfer",
        accountId: FIXTURE_IDS.aisyah,
        submit,
        toSent: (_draft, data) => ({ balance: data.from_balance_after }),
        fromTransaction: (_draft: Draft, _transaction: Transaction) => ({ balance: null }),
        describe: (draft) => ({ amount: draft.amount, counterpartyName: "Daniel Tan", counterpartyId: FIXTURE_IDS.daniel, reference: null }),
        onSent,
      }),
    }),
    { wrapper },
  );
  return { db, hook, submit, onSent, setScenario: (next: Scenario) => (current = next) };
};

// The hook refuses to send or check while frozen, so wait until L1 has answered once.
const ready = (hook: ReturnType<typeof setup>["hook"]) => waitFor(() => expect(hook.result.current.frozen).toBe(false));

test("a sent transfer reaches sent and calls onSent with the response", async () => {
  const { hook, onSent } = setup();
  await ready(hook);
  act(() => hook.result.current.money.review({ amount: "250.00" }));
  await act(() => hook.result.current.money.send());
  expect(hook.result.current.money.state).toMatchObject({ status: "sent", sent: { balance: "1000.0000" } });
  expect(onSent).toHaveBeenCalledWith({ balance: "1000.0000" });
});

test("a double click on Send sends one request", async () => {
  const { hook, submit } = setup();
  await ready(hook);
  act(() => hook.result.current.money.review({ amount: "250.00" }));
  await act(async () => {
    const first = hook.result.current.money.send();
    const second = hook.result.current.money.send();
    await Promise.all([first, second]);
  });
  expect(submit).toHaveBeenCalledTimes(1);
});

test("an unknown outcome is saved to the session list; a check that finds nothing marks it Not sent", async () => {
  const { hook, setScenario } = setup("network-error");
  await ready(hook);
  act(() => hook.result.current.money.review({ amount: "250.00" }));
  await act(() => hook.result.current.money.send());
  const { state } = hook.result.current;
  expect(state.status).toBe("unknown");
  expect(readAttempts(FIXTURE_IDS.aisyah)).toMatchObject([{ state: "unknown", amount: "250.00", counterpartyName: "Daniel Tan" }]);

  setScenario("normal");
  await act(() => hook.result.current.money.check());
  expect(hook.result.current.money.state).toMatchObject({ status: "not_sent", carriedId: state.status === "unknown" ? state.id : "" });
  expect(readAttempts(FIXTURE_IDS.aisyah)).toMatchObject([{ state: "not_sent" }]);
});

test("a check that finds the transaction resolves to sent and leaves the session list", async () => {
  const { db, hook, onSent, setScenario } = setup("network-error");
  await ready(hook);
  act(() => hook.result.current.money.review({ amount: "250.00" }));
  await act(() => hook.result.current.money.send());
  const { state } = hook.result.current;
  if (state.status !== "unknown") throw new Error("expected unknown");
  // The server committed after all: the connection dropped on the way back.
  db.transfer({ id: state.id, from_account_id: FIXTURE_IDS.aisyah, to_account_id: FIXTURE_IDS.daniel, amount: "250.00" });
  setScenario("normal");
  await act(() => hook.result.current.money.check());
  expect(hook.result.current.money.state.status).toBe("sent");
  expect(onSent).toHaveBeenCalledWith({ balance: null });
  expect(readAttempts(FIXTURE_IDS.aisyah)).toEqual([]);
});

test("a failed write is saved to the session list with its message", async () => {
  const { hook } = setup("db-unavailable");
  await ready(hook);
  act(() => hook.result.current.money.review({ amount: "250.00" }));
  await act(() => hook.result.current.money.send());
  expect(hook.result.current.money.state).toMatchObject({ status: "failed", failure: { title: "Transfer failed" } });
  expect(readAttempts(FIXTURE_IDS.aisyah)).toMatchObject([{ state: "failed", message: "Transfer failed. No money moved." }]);
});

test("a rejection goes back to the form and is not saved", async () => {
  const { hook } = setup();
  await ready(hook);
  act(() => hook.result.current.money.review({ amount: "99999.00" }));
  await act(() => hook.result.current.money.send());
  expect(hook.result.current.money.state).toMatchObject({ status: "rejected", rejection: { field: "amount" } });
  expect(readAttempts(FIXTURE_IDS.aisyah)).toEqual([]);
});
```

Create `frontend/src/outcome/OutcomePanel.test.tsx`:

```tsx
import { fireEvent, render, screen } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { ToastProvider } from "../components/feedback/Toast";
import type { RequestDebug } from "../lib/api";
import type { OutcomeState } from "./machine";
import { failureFor, STILL_UNREACHABLE, UNKNOWN_MESSAGE } from "./messages";
import { OutcomePanel, RejectedNote } from "./OutcomePanel";

const ID = "7f1c2b3a-4d5e-4f60-8a71-b2c3d4e5f607";
const debug: RequestDebug = { method: "POST", path: "/api/transfers", status: 503, kind: "envelope", code: "DB_UNAVAILABLE", requestId: "r", transactionId: ID, elapsedMs: 9, startedAtUtc: "t" };
type State = OutcomeState<{ amount: string }, { balance: string }>;
const draft = { amount: "250.00" };

const renderPanel = (state: State, handlers: Partial<Record<"onCheck" | "onReset" | "onSendAgain", () => void>> = {}) =>
  render(
    <ToastProvider>
      <OutcomePanel
        kind="transfer"
        state={state}
        onCheck={handlers.onCheck ?? vi.fn()}
        onReset={handlers.onReset ?? vi.fn()}
        onSendAgain={handlers.onSendAgain ?? vi.fn()}
        renderSent={(sent) => <p>sent {sent.balance}</p>}
      />
    </ToastProvider>,
  );

test("failed: danger alert, No money moved, the transaction ID, debug detail and Start a new transfer", () => {
  const onReset = vi.fn();
  renderPanel({ status: "failed", draft, id: ID, failure: failureFor("transfer", "DB_UNAVAILABLE"), debug, carriedId: null }, { onReset });
  expect(screen.getByRole("alert")).toHaveTextContent("Transfer failed");
  expect(screen.getByText("No money moved.")).toBeInTheDocument();
  expect(screen.getByText(ID)).toBeInTheDocument();
  expect(screen.getByText("Debug detail")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Start a new transfer" }));
  expect(onReset).toHaveBeenCalled();
});

test("unknown: the cause-neutral message and Check status, never Send again", () => {
  const onCheck = vi.fn();
  renderPanel({ status: "unknown", draft, id: ID, debug, message: null, carriedId: null }, { onCheck });
  expect(screen.getByText(UNKNOWN_MESSAGE)).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Send again" })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Check status" }));
  expect(onCheck).toHaveBeenCalled();
});

test("unknown after a failed check says so", () => {
  renderPanel({ status: "unknown", draft, id: ID, debug, message: STILL_UNREACHABLE, carriedId: null });
  expect(screen.getByText(STILL_UNREACHABLE)).toBeInTheDocument();
});

test("checking shows Check status as loading", () => {
  renderPanel({ status: "checking", draft, id: ID, debug, carriedId: null });
  expect(screen.getByRole("button", { name: "Check status" })).toHaveAttribute("aria-busy", "true");
});

test("not sent: offers Send again and Edit details", () => {
  const onSendAgain = vi.fn();
  renderPanel({ status: "not_sent", draft, id: ID, carriedId: ID }, { onSendAgain });
  expect(screen.getByText("The service has no record of this transfer, so no money moved. You can send it again.")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Send again" }));
  expect(onSendAgain).toHaveBeenCalled();
  expect(screen.getByRole("button", { name: "Edit details" })).toBeInTheDocument();
});

test("sent renders through renderSent", () => {
  renderPanel({ status: "sent", draft, id: ID, sent: { balance: "1000.0000" }, carriedId: null });
  expect(screen.getByText("sent 1000.0000")).toBeInTheDocument();
});

test("RejectedNote shows a form-level message and the debug block", () => {
  render(
    <ToastProvider>
      <RejectedNote rejection={{ field: null, message: "The service didn't accept these details. Check them and review again." }} debug={debug} />
    </ToastProvider>,
  );
  expect(screen.getByRole("alert")).toHaveTextContent("The service didn't accept these details.");
  expect(screen.getByText("Debug detail")).toBeInTheDocument();
});
```

Add to `frontend/src/components/failover/failover.test.tsx`:

```tsx
test("UnknownOutcome's default message does not name a cause (CC-040)", () => {
  render(
    <ToastProvider>
      <UnknownOutcome transactionId="3f2a9c1e-0b6f-4a5b-9d51-3a2d7f6e81be" onCheckStatus={() => undefined} />
    </ToastProvider>,
  );
  expect(screen.getByText("The service didn't confirm this request, so money may or may not have moved. Check status before sending again.")).toBeInTheDocument();
});

test("UnknownOutcome disables Check status with a reason during a run", () => {
  render(
    <ToastProvider>
      <UnknownOutcome transactionId="3f2a9c1e-0b6f-4a5b-9d51-3a2d7f6e81be" onCheckStatus={() => undefined} disabledReason="Paused while an experiment run is in progress." />
    </ToastProvider>,
  );
  expect(screen.getByRole("button", { name: "Check status" })).toBeDisabled();
  expect(screen.getAllByText("Paused while an experiment run is in progress.").length).toBeGreaterThan(0);
});
```

(If `failover.test.tsx` does not already import `ToastProvider`, add `import { ToastProvider } from "../feedback/Toast";`.)

Run: `npx vitest run src/outcome src/components/failover`
Expected: FAIL: `./useMoneyRequest` and `./OutcomePanel` do not resolve, and the UnknownOutcome tests fail on the old text.

- [ ] **Step 8: Write the hook, the panel and the UnknownOutcome change**

In `frontend/src/components/failover/UnknownOutcome.tsx`:

1. Add to `UnknownOutcomeProps`:

```ts
  /** Run lock: Check status is a request, so it waits for the run to end (SCREENS.md 1.6). */
  disabledReason?: string;
```

2. Replace `DEFAULT_MESSAGE` with:

```ts
// Cause-neutral (CC-040 item 4): the outcome is unknown after a timeout, a dropped connection or an unreadable body alike.
const DEFAULT_MESSAGE = "The service didn't confirm this request, so money may or may not have moved. Check status before sending again.";
```

3. Destructure `disabledReason` in the component's parameters and change the button to:

```tsx
        <Button loading={checking} onClick={onCheckStatus} disabled={disabledReason !== undefined} disabledReason={disabledReason}>
          Check status
        </Button>
```

Create `frontend/src/outcome/useMoneyRequest.ts`:

```ts
import { useReducer, useRef } from "react";
import { useApi } from "../app/ApiContext";
import { useFrozen } from "../app/runStatus";
import { runCheck, type Outcome, type RequestDebug, type Transaction } from "../lib/api";
import { initialOutcome, outcomeReducer, type OutcomeEvent, type OutcomeState } from "./machine";
import { failureFor, NOT_SENT_MESSAGE, rejectionFor, STILL_UNREACHABLE, UNKNOWN_MESSAGE, type MoneyKind } from "./messages";
import { removeAttempt, upsertAttempt, type SessionAttempt } from "./sessionAttempts";

export type RunResult<T> = { outcome: Outcome; data: T | undefined; debug: RequestDebug };
export type AttemptDetails = Pick<SessionAttempt, "amount" | "counterpartyName" | "counterpartyId" | "reference">;

export type MoneyRequestConfig<D, T, S> = {
  kind: MoneyKind;
  accountId: string;
  submit: (draft: D, id: string) => Promise<RunResult<T>>;
  toSent: (draft: D, data: T) => S;
  fromTransaction: (draft: D, transaction: Transaction) => S;
  describe: (draft: D) => AttemptDetails;
  onSent: (sent: S) => void;
};

/** Debug fields for the one case with no request record: submit itself threw (a bug). */
const localDebug = (id: string): RequestDebug => ({
  method: "POST",
  path: "(not sent by the client)",
  status: null,
  kind: "network",
  code: null,
  requestId: null,
  transactionId: id,
  elapsedMs: 0,
  startedAtUtc: new Date().toISOString(),
});

/**
 * The outcome state machine for /send and /topup (SCREENS.md 2), plus the session list (2.4).
 * Critical: anything that is not a clear success, rejection or failure ends in unknown.
 */
export const useMoneyRequest = <D, T, S>(config: MoneyRequestConfig<D, T, S>) => {
  const api = useApi();
  const frozen = useFrozen();
  const [state, dispatch] = useReducer(
    (current: OutcomeState<D, S>, event: OutcomeEvent<D, S>) => outcomeReducer(current, event),
    undefined,
    () => initialOutcome<D, S>(),
  );
  // Blocks a second request while one is in flight (double click, Enter plus click).
  const inFlight = useRef(false);
  const { kind, accountId } = config;

  const remember = (draft: D, id: string, attemptState: SessionAttempt["state"], message: string) =>
    upsertAttempt(accountId, { ...config.describe(draft), id, kind, state: attemptState, message, at: new Date().toISOString() });

  const send = async (): Promise<void> => {
    if (state.status !== "reviewing" || inFlight.current || frozen) return;
    inFlight.current = true;
    const { draft, id } = state;
    dispatch({ type: "submit" });
    try {
      const { outcome, data, debug } = await config.submit(draft, id);
      if (outcome.state === "sent" && data !== undefined) {
        const sent = config.toSent(draft, data);
        dispatch({ type: "sent", sent });
        removeAttempt(accountId, id);
        config.onSent(sent);
      } else if (outcome.state === "rejected") {
        dispatch({ type: "rejected", rejection: rejectionFor(kind, outcome.code), debug });
      } else if (outcome.state === "failed") {
        const failure = failureFor(kind, outcome.code);
        dispatch({ type: "failed", failure, debug });
        remember(draft, id, "failed", `${failure.title}. ${failure.message}`);
      } else {
        dispatch({ type: "unknown", debug });
        remember(draft, id, "unknown", UNKNOWN_MESSAGE);
      }
    } catch (error) {
      // runRequest never throws, so this is a bug in the caller. Money may still have moved.
      console.error("The request handler failed; treating the outcome as unknown", error);
      dispatch({ type: "unknown", debug: localDebug(id) });
      remember(draft, id, "unknown", UNKNOWN_MESSAGE);
    } finally {
      inFlight.current = false;
    }
  };

  const check = async (): Promise<void> => {
    if (state.status !== "unknown" || inFlight.current || frozen) return;
    inFlight.current = true;
    const { draft, id } = state;
    dispatch({ type: "check" });
    try {
      const { outcome, transaction, debug } = await runCheck(api, id);
      if (outcome.state === "sent" && transaction) {
        const sent = config.fromTransaction(draft, transaction);
        dispatch({ type: "check_sent", sent });
        removeAttempt(accountId, id);
        config.onSent(sent);
      } else if (outcome.state === "not_sent") {
        dispatch({ type: "check_not_sent" });
        remember(draft, id, "not_sent", NOT_SENT_MESSAGE[kind]);
      } else {
        dispatch({ type: "check_unknown", debug });
        remember(draft, id, "unknown", STILL_UNREACHABLE);
      }
    } catch (error) {
      console.error("Check status failed unexpectedly; the outcome stays unknown", error);
      dispatch({ type: "check_unknown", debug: localDebug(id) });
    } finally {
      inFlight.current = false;
    }
  };

  return {
    state,
    review: (draft: D) => dispatch({ type: "review", draft, newId: crypto.randomUUID() }),
    back: () => dispatch({ type: "back" }),
    edit: () => dispatch({ type: "edit" }),
    reset: () => dispatch({ type: "reset" }),
    send,
    check,
  };
};
```

Create `frontend/src/outcome/OutcomePanel.tsx`:

```tsx
import type { ReactNode } from "react";
import { useFreezeReason } from "../app/runStatus";
import { Button } from "../components/actions/Button";
import { IdText } from "../components/data/IdText";
import { DebugDetails } from "../components/failover/DebugDetails";
import { UnknownOutcome } from "../components/failover/UnknownOutcome";
import { InlineAlert } from "../components/feedback/InlineAlert";
import type { RequestDebug } from "../lib/api";
import type { OutcomeState } from "./machine";
import { NOT_SENT_MESSAGE, type MoneyKind, type Rejection } from "./messages";

const START_NEW: Record<MoneyKind, string> = { transfer: "Start a new transfer", topup: "Start a new top-up" };
const SEND_AGAIN: Record<MoneyKind, string> = { transfer: "Send again", topup: "Top up again" };

/** Prod shows the transaction ID with a copy button, so a report can be matched to server logs (SCREENS.md 2.3). */
const TransactionIdLine = ({ id }: { id: string }) => (
  <p className="mt-xs flex flex-wrap items-center gap-xs text-body-sm text-fg-muted">
    Transaction ID <IdText id={id} name="Transaction ID" />
  </p>
);

export type OutcomePanelProps<D, S> = {
  kind: MoneyKind;
  state: OutcomeState<D, S>;
  onCheck: () => void;
  onReset: () => void;
  onSendAgain: () => void;
  renderSent: (sent: S, id: string) => ReactNode;
};

/** The outcome shown on the page after the review dialog closes (SCREENS.md 2.2). */
export const OutcomePanel = <D, S>({ kind, state, onCheck, onReset, onSendAgain, renderSent }: OutcomePanelProps<D, S>) => {
  const freezeReason = useFreezeReason();
  switch (state.status) {
    case "sent":
      return <>{renderSent(state.sent, state.id)}</>;
    case "failed":
      return (
        <div className="flex flex-col gap-sm">
          <InlineAlert
            variant="danger"
            title={state.failure.title}
            announce
            actions={
              <Button variant="secondary" onClick={onReset}>
                {START_NEW[kind]}
              </Button>
            }
          >
            <p>{state.failure.message}</p>
            <TransactionIdLine id={state.id} />
          </InlineAlert>
          <DebugDetails debug={state.debug} />
        </div>
      );
    case "unknown":
    case "checking":
      return (
        <UnknownOutcome
          transactionId={state.id}
          onCheckStatus={onCheck}
          checking={state.status === "checking"}
          message={state.status === "unknown" ? (state.message ?? undefined) : undefined}
          disabledReason={freezeReason ?? undefined}
          detail={<DebugDetails debug={state.debug} />}
        />
      );
    case "not_sent":
      return (
        <InlineAlert
          variant="info"
          title="Not sent"
          announce
          actions={
            <>
              <Button onClick={onSendAgain} disabled={freezeReason !== null} disabledReason={freezeReason ?? undefined}>
                {SEND_AGAIN[kind]}
              </Button>
              <Button variant="secondary" onClick={onReset}>
                Edit details
              </Button>
            </>
          }
        >
          <p>{NOT_SENT_MESSAGE[kind]}</p>
          <TransactionIdLine id={state.id} />
        </InlineAlert>
      );
    default:
      return null;
  }
};

/** Under the form after a rejection: a form-level message when no field fits, and the debug block. */
export const RejectedNote = ({ rejection, debug }: { rejection: Rejection; debug: RequestDebug }) => (
  <div className="flex flex-col gap-sm">
    {rejection.field === null ? <InlineAlert variant="danger" title="Not sent" announce>{rejection.message}</InlineAlert> : null}
    <DebugDetails debug={debug} />
  </div>
);
```

- [ ] **Step 9: Run the tests**

Run: `npx vitest run src/outcome src/components/failover src/lib/api.test.ts`
Expected: PASS: machine 23, session attempts 5, hook 6, panel 7, the two new UnknownOutcome tests and the new API tests. The Phase B UnknownOutcome test still passes, because it checks only the buttons.

- [ ] **Step 10: Run the suite, typecheck and commit**

Run: `npm test && npm run typecheck`
Expected: all pass.

```bash
git add ../docs/dev-notes/checkpoint-c.md ../docs/dev-notes/IMPLEMENTATION_NOTES.md src/lib/api.ts src/lib/api.test.ts src/components/failover src/outcome
git commit -m "phase-c/7: add the shared outcome state machine, T3 check and session attempts

Co-Authored-By: Claude <claude@anthropic.com>"
```

---

### Task 8a: `/` Home (brief step 8, SCREENS.md 4.1)

**Files:**
- Create: `frontend/src/lib/months.ts`, `frontend/src/app/receiptState.ts`, `frontend/src/app/history.tsx`, `frontend/src/pages/HomePage.tsx`
- Modify: `frontend/src/app/queries.ts` (Q3, Q5), `frontend/src/routes.tsx` (index route), `frontend/src/routes.test.tsx`
- Delete: `frontend/src/FoundationPage.tsx` (the Phase B placeholder, replaced by the real home route)
- Test: `frontend/src/lib/months.test.ts`, `frontend/src/pages/HomePage.test.tsx`
- Notes: CC-047 in `docs/dev-notes/checkpoint-c.md`

**Interfaces:**
- Consumes: `useRequiredAccount` (Task 4); `useDisplayedBalance` (Task 6); `useRunStatus`, `useFreezeReason` (Task 5); `useWalletQuery`, `useApi`, `queryKeys` (Task 4); Phase B `BalanceCard`, `Card`, `DataTable`, `Column`, `AmountText`, `StatusBadge`, `Timestamp`, `IdText`, `EmptyState`, `Select`, `Skeleton`, `PageHeader`, `Button`, `buttonClasses`.
- Produces:
  - `todayKl(now: Date): string` ("YYYY-MM-DD"), `currentMonthKl(now)`, `recentMonths(now, count): string[]` (newest first, "YYYY-MM"), `monthLabel(month): string` ("September 2026"), `monthStart(month)` (`src/lib/months.ts`).
  - `ReceiptLinkState = { knownSent: true; receipt?: Transaction }`, `isReceiptLinkState(state: unknown)` (`src/app/receiptState.ts`). Every link to a receipt passes it.
  - `HistoryRow` type and `historyColumns: Column<HistoryRow>[]` (`src/app/history.tsx`), reused by `/activity`.
  - `queryKeys.history(accountId, filter: "all" | "in" | "out", cursor: string | null, limit: number)`, `queryKeys.summary(accountId, month)`, `readHistory(api, accountId, { direction, cursor, limit })`, `readSummary(api, accountId, month)`.

- [ ] **Step 1: Log the step split and the Home choices**

Append to `docs/dev-notes/checkpoint-c.md`:

```markdown
### CC-047 · Decision · Phase C · 2026-09-26
- **What:** Brief step 8 is committed one route at a time, `phase-c/8a` (Home) to `phase-c/8h` (Status), in the SCREENS.md order. Route 4.9 was built with the shell (CC-043). On Home, while frozen, "Send money" and "Top up" become disabled buttons with one shared reason line; otherwise they are links styled as buttons. The month list is the current month and the 5 before it, counted in `Asia/Kuala_Lumpur` like Q5 (G5). Links to a receipt carry `{ knownSent: true }`, so the receipt can tell "not caught up yet" from "no such transaction" (SCREENS.md 4.5).
- **Why:** One commit per route keeps each reviewable, as CC-034 did for components. SCREENS.md 4.1 does not say how disabled actions look, or which time zone the month list uses.
- **Alternatives:** One commit for all routes (rejected: too large to review).
- **Affects:** `frontend/src/pages/*`, `frontend/src/lib/months.ts`, `frontend/src/app/receiptState.ts`
- **Needs review:** No
```

- [ ] **Step 2: Write the failing month tests, then the helpers**

Create `frontend/src/lib/months.test.ts`:

```ts
// @vitest-environment node
import { expect, test } from "vitest";
import { currentMonthKl, monthLabel, monthStart, recentMonths, todayKl } from "./months";

test("months are counted in Asia/Kuala_Lumpur (G5): 16:30 UTC on 30 September is 1 October there", () => {
  const now = new Date("2026-09-30T16:30:00Z");
  expect(todayKl(now)).toBe("2026-10-01");
  expect(currentMonthKl(now)).toBe("2026-10");
});

test("the current month and the 5 before it, newest first, across a year boundary", () => {
  expect(recentMonths(new Date("2026-02-10T04:00:00Z"), 6)).toEqual(["2026-02", "2026-01", "2025-12", "2025-11", "2025-10", "2025-09"]);
});

test("labels and month starts", () => {
  expect(monthLabel("2026-09")).toBe("September 2026");
  expect(monthStart("2026-09")).toBe("2026-09-01");
});
```

Run: `npx vitest run src/lib/months.test.ts`
Expected: FAIL, "Failed to resolve import ./months".

Create `frontend/src/lib/months.ts`:

```ts
// Q5 counts months in Malaysia time (G5), so the month list and the export dates do too.
const TIME_ZONE = "Asia/Kuala_Lumpur";
const klDate = new Intl.DateTimeFormat("en-CA", { timeZone: TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit" });
const label = new Intl.DateTimeFormat("en-MY", { month: "long", year: "numeric", timeZone: "UTC" });

/** "YYYY-MM-DD" in Malaysia time. */
export const todayKl = (now: Date): string => klDate.format(now);

/** "YYYY-MM" in Malaysia time. */
export const currentMonthKl = (now: Date): string => todayKl(now).slice(0, 7);

/** The current month and the (count - 1) before it, newest first. */
export const recentMonths = (now: Date, count: number): string[] => {
  const [year = 1970, month = 1] = currentMonthKl(now)
    .split("-")
    .map((part) => parseInt(part, 10));
  return Array.from({ length: count }, (_, offset) => {
    const index = year * 12 + (month - 1) - offset;
    const y = Math.floor(index / 12);
    const m = (index % 12) + 1;
    return `${y}-${String(m).padStart(2, "0")}`;
  });
};

export const monthLabel = (month: string): string => label.format(new Date(`${month}-01T00:00:00Z`));

export const monthStart = (month: string): string => `${month}-01`;
```

Run: `npx vitest run src/lib/months.test.ts`
Expected: PASS, 3 tests.

- [ ] **Step 3: Add the Q3 and Q5 reads, the receipt link state and the shared history columns**

Add to `queryKeys` in `frontend/src/app/queries.ts`:

```ts
  history: (accountId: string, filter: "all" | "in" | "out", cursor: string | null, limit: number) => ["history", accountId, filter, cursor, limit] as const,
  summary: (accountId: string, month: string) => ["summary", accountId, month] as const,
```

and append:

```ts
export type HistoryQuery = { direction: "in" | "out" | null; cursor: string | null; limit: number };

/** Q3: history on the replica (G2, G10). Null parameters are left out of the query string. */
export const readHistory = (api: ApiClient, accountId: string, { direction, cursor, limit }: HistoryQuery) => {
  const query = { limit, ...(direction ? { direction } : {}), ...(cursor ? { cursor } : {}) };
  const search = new URLSearchParams({ limit: String(limit), ...(direction ? { direction } : {}), ...(cursor ? { cursor } : {}) });
  return runRead({ method: "GET", path: `/api/query/accounts/${accountId}/transactions?${search.toString()}` }, () =>
    api.GET("/api/query/accounts/{account_id}/transactions", { params: { path: { account_id: accountId }, query } }),
  );
};

/** Q5: money in and money out for one month, in Malaysia time (G5, G10). */
export const readSummary = (api: ApiClient, accountId: string, month: string) =>
  runRead({ method: "GET", path: `/api/query/accounts/${accountId}/summary?month=${month}` }, () =>
    api.GET("/api/query/accounts/{account_id}/summary", { params: { path: { account_id: accountId }, query: { month } } }),
  );
```

Create `frontend/src/app/receiptState.ts`:

```ts
import type { Transaction } from "../lib/api";

/**
 * Router state on every link to /activity/:id. knownSent says the transaction exists, so a
 * Q4 404 means the replica has not caught up (SCREENS.md 4.5). receipt skips Q4 entirely.
 */
export type ReceiptLinkState = { knownSent: true; receipt?: Transaction };

export const isReceiptLinkState = (state: unknown): state is ReceiptLinkState =>
  typeof state === "object" && state !== null && "knownSent" in state && state.knownSent === true;
```

Create `frontend/src/app/history.tsx`:

```tsx
import { Link } from "react-router";
import type { components } from "../api/schema";
import { AmountText } from "../components/data/AmountText";
import type { Column } from "../components/data/DataTable";
import { StatusBadge } from "../components/data/StatusBadge";
import { Timestamp } from "../components/data/Timestamp";
import type { ReceiptLinkState } from "./receiptState";

export type HistoryRow = components["schemas"]["HistoryRow"];

const RECEIPT_STATE: ReceiptLinkState = { knownSent: true };

/** SCREENS.md 4.4.5: date, counterparty, reference, type badge, amount. Shared by Home and Activity. */
export const historyColumns: Column<HistoryRow>[] = [
  { key: "date", header: "Date", cell: (row) => <Timestamp iso={row.created_at} /> },
  {
    key: "counterparty",
    header: "Counterparty",
    cell: (row) => (
      <Link to={`/activity/${row.id}`} state={RECEIPT_STATE} className="text-accent-text underline underline-offset-2">
        {row.direction === "topup" ? "Top-up" : (row.counterparty_name ?? "Unknown account")}
      </Link>
    ),
  },
  { key: "reference", header: "Reference", cell: (row) => row.reference ?? "" },
  { key: "type", header: "Type", cell: (row) => <StatusBadge kind={row.direction} /> },
  {
    key: "amount",
    header: "Amount",
    align: "right",
    cell: (row) => <AmountText amount={row.amount} direction={row.direction === "sent" ? "out" : "in"} />,
  },
];
```

- [ ] **Step 4: Write the failing Home tests**

Create `frontend/src/pages/HomePage.test.tsx`:

```tsx
import { screen, within } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { expect, test, vi } from "vitest";
import { formatMoney } from "../lib/money";
import { currentMonthKl } from "../lib/months";
import { createMockDb } from "../mocks/db";
import { FIXTURE_IDS } from "../mocks/fixtures";
import { errorBody } from "../mocks/handlers";
import { renderApp } from "../test/renderApp";

// Testing Library collapses the non-breaking space Intl puts after "RM" into a normal space.
const shown = (value: string) => formatMoney(value).replace("\u00a0", " ");

test("Home shows the account, the balance, this month's totals and 5 recent rows", async () => {
  const db = createMockDb();
  const summary = db.summary(FIXTURE_IDS.aisyah, currentMonthKl(new Date()));
  if (!summary.ok) throw new Error("fixture summary failed");
  renderApp({ db });
  expect(screen.getByRole("heading", { level: 1, name: "Home" })).toBeInTheDocument();
  expect(await screen.findByText("Aisyah Rahman")).toBeInTheDocument();
  expect(await screen.findByText("RM 1,250.00")).toBeInTheDocument();
  const month = screen.getByRole("region", { name: "This month" });
  expect(await within(month).findByText(`+${shown(summary.body.money_in)}`)).toBeInTheDocument();
  expect(within(month).getByText(`-${shown(summary.body.money_out)}`)).toBeInTheDocument();
  const table = await screen.findByRole("table", { name: "Recent activity" });
  await within(table).findAllByRole("link");
  expect(within(table).getAllByRole("row")).toHaveLength(6);
  expect(screen.getByRole("link", { name: "See all activity" })).toHaveAttribute("href", "/activity");
  expect(screen.getByRole("link", { name: "Send money" })).toHaveAttribute("href", "/send");
  expect(screen.getByRole("link", { name: "Top up" })).toHaveAttribute("href", "/topup");
});

test("the month select offers the current month and the 5 before it", async () => {
  renderApp();
  const select = await screen.findByLabelText("Month");
  expect(within(select).getAllByRole("option")).toHaveLength(6);
});

test("an account with no history shows the empty state with a Top up link", async () => {
  renderApp({ activeAccountId: FIXTURE_IDS.hana });
  expect(await screen.findByText("No transactions yet. Top up to add money to this account.")).toBeInTheDocument();
  expect(await screen.findByText("RM 0.00")).toBeInTheDocument();
});

test("a failed Q2 with nothing known shows Balance unavailable", async () => {
  renderApp({ overrides: [http.get("*/api/query/accounts/:id", () => HttpResponse.json(errorBody("DB_UNAVAILABLE", "down"), { status: 503 }))] });
  expect(await screen.findByText("Balance unavailable")).toBeInTheDocument();
});

test("during a run the actions are disabled with the reason and nothing but L1 is requested", async () => {
  const { requests } = renderApp({ scenario: "run-active" });
  expect((await screen.findAllByText("Paused while an experiment run is in progress.")).length).toBeGreaterThan(0);
  expect(screen.getByRole("button", { name: "Send money" })).toBeDisabled();
  expect(screen.getByRole("button", { name: "Top up" })).toBeDisabled();
  expect(requests.every((entry) => entry === "GET /api/loadgen/status")).toBe(true);
});

test("a malformed balance hits the route error boundary and the shell stays usable (CC-040)", async () => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  const account = createMockDb().getAccount(FIXTURE_IDS.aisyah, "replica");
  renderApp({ overrides: [http.get("*/api/query/accounts/:id", () => HttpResponse.json({ ...account, balance: "12abc" }))] });
  expect(await screen.findByRole("heading", { name: "This page stopped working." })).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "Wallet" })).toBeInTheDocument();
  expect(screen.getAllByRole("link", { name: "Activity" })[0]).toBeInTheDocument();
});
```

Run: `npx vitest run src/pages/HomePage.test.tsx`
Expected: FAIL: the home route still shows the Phase B placeholder, so the "Home" heading is missing.

- [ ] **Step 5: Write the Home page and route it**

Create `frontend/src/pages/HomePage.tsx`:

```tsx
import { CircleAlert } from "lucide-react";
import { useId, useMemo, useState } from "react";
import { Link } from "react-router";
import { useRequiredAccount } from "../app/activeAccount";
import { useApi } from "../app/ApiContext";
import { useDisplayedBalance } from "../app/balances";
import { historyColumns } from "../app/history";
import { queryKeys, readHistory, readSummary } from "../app/queries";
import { useFreezeReason, useRunStatus } from "../app/runStatus";
import { useWalletQuery } from "../app/useWalletQuery";
import { Button, buttonClasses } from "../components/actions/Button";
import { AmountText } from "../components/data/AmountText";
import { BalanceCard } from "../components/data/BalanceCard";
import { Card } from "../components/data/Card";
import { DataTable } from "../components/data/DataTable";
import { IdText } from "../components/data/IdText";
import { EmptyState } from "../components/feedback/EmptyState";
import { Skeleton } from "../components/feedback/Skeleton";
import { Select } from "../components/forms/Select";
import { PageHeader } from "../components/layout/PageHeader";
import { monthLabel, recentMonths } from "../lib/months";

const PAUSED = "Paused during experiment run";

/** Send money and Top up. While frozen they are disabled buttons with one reason line (CC-047). */
const Actions = () => {
  const reason = useFreezeReason();
  if (reason !== null) {
    return (
      <div className="flex flex-col gap-xs">
        <div className="flex flex-wrap gap-sm">
          <Button disabled>Send money</Button>
          <Button variant="secondary" disabled>
            Top up
          </Button>
        </div>
        <p className="text-body-sm text-fg-muted">{reason}</p>
      </div>
    );
  }
  return (
    <div className="flex flex-wrap gap-sm">
      <Link to="/send" className={buttonClasses("primary")}>
        Send money
      </Link>
      <Link to="/topup" className={buttonClasses("secondary")}>
        Top up
      </Link>
    </div>
  );
};

/** Q5 with a month select: current month and the 5 before it (SCREENS.md 4.1.4). */
const MonthCard = ({ accountId }: { accountId: string }) => {
  const api = useApi();
  const { running } = useRunStatus();
  const months = useMemo(() => recentMonths(new Date(), 6), []);
  const [month, setMonth] = useState(months[0] ?? "");
  const headingId = useId();
  const selectId = useId();
  const summary = useWalletQuery({ queryKey: queryKeys.summary(accountId, month), queryFn: () => readSummary(api, accountId, month) });

  return (
    <Card aria-labelledby={headingId} className="flex flex-col gap-md">
      <div className="flex flex-wrap items-center justify-between gap-sm">
        <h2 id={headingId} className="text-label-lg text-fg">
          This month
        </h2>
        <div className="flex items-center gap-xs">
          <label htmlFor={selectId} className="text-label-md text-fg-muted">
            Month
          </label>
          <Select id={selectId} value={month} onChange={(event) => setMonth(event.target.value)}>
            {months.map((value) => (
              <option key={value} value={value}>
                {monthLabel(value)}
              </option>
            ))}
          </Select>
        </div>
      </div>
      {summary.data ? (
        <dl className="grid grid-cols-2 gap-md">
          <div className="flex flex-col gap-xs">
            <dt className="text-label-md text-fg-muted">Money in</dt>
            <dd className="text-metric-md">
              <AmountText amount={summary.data.money_in} direction="in" />
            </dd>
          </div>
          <div className="flex flex-col gap-xs">
            <dt className="text-label-md text-fg-muted">Money out</dt>
            <dd className="text-metric-md">
              <AmountText amount={summary.data.money_out} direction="out" />
            </dd>
          </div>
        </dl>
      ) : summary.isError ? (
        <p className="flex items-center gap-xs text-body-md text-danger-fg">
          <CircleAlert aria-hidden className="size-4 shrink-0" />
          Can't load this month's totals. Try again in a moment.
        </p>
      ) : (
        <div className="grid grid-cols-2 gap-md">
          <Skeleton className="h-control-sm" />
          <Skeleton className="h-control-sm" />
        </div>
      )}
      {running ? <p className="text-body-sm text-fg-muted">{PAUSED}</p> : null}
    </Card>
  );
};

/** Q3 with limit=5 and a link to /activity (SCREENS.md 4.1.5). */
const RecentActivity = ({ accountId }: { accountId: string }) => {
  const api = useApi();
  const { running } = useRunStatus();
  const headingId = useId();
  const recent = useWalletQuery({
    queryKey: queryKeys.history(accountId, "all", null, 5),
    queryFn: () => readHistory(api, accountId, { direction: null, cursor: null, limit: 5 }),
  });
  const rows = recent.data?.items ?? [];

  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-sm">
      <div className="flex flex-wrap items-center justify-between gap-sm">
        <h2 id={headingId} className="text-label-lg text-fg">
          Recent activity
        </h2>
        <Link to="/activity" className="text-label-md text-accent-text underline underline-offset-2">
          See all activity
        </Link>
      </div>
      {running ? <p className="text-body-sm text-fg-muted">{PAUSED}</p> : null}
      {recent.data && rows.length === 0 ? (
        <EmptyState
          message="No transactions yet. Top up to add money to this account."
          action={
            <Link to="/topup" className={buttonClasses("secondary")}>
              Top up
            </Link>
          }
        />
      ) : (
        <DataTable
          caption="Recent activity"
          columns={historyColumns}
          rows={rows}
          rowKey={(row) => row.id}
          state={recent.data ? "ready" : recent.isError ? "error" : "loading"}
          emptyMessage="No transactions yet."
          errorMessage="Can't load recent activity. Try again in a moment."
          skeletonRows={5}
        />
      )}
    </section>
  );
};

/** SCREENS.md 4.1: balance, this month's totals and the two main actions. */
export const HomePage = () => {
  const { accountId, account } = useRequiredAccount();
  const balance = useDisplayedBalance(accountId);
  return (
    <div className="mx-auto flex max-w-table flex-col gap-lg">
      <div>
        <PageHeader title="Home" />
        <div className="-mt-md flex flex-wrap items-center gap-sm text-body-md text-fg">
          {account ? <span>{account.owner_name}</span> : <Skeleton className="h-5 w-40" />}
          <IdText id={accountId} name="Account ID" />
        </div>
      </div>
      <BalanceCard balance={balance.balance} asOf={balance.asOf} loading={balance.loading} status={balance.status} />
      <Actions />
      <MonthCard accountId={accountId} />
      <RecentActivity accountId={accountId} />
    </div>
  );
};
```

In `frontend/src/routes.tsx`, replace the `FoundationPage` import with `import { HomePage } from "./pages/HomePage";` and the index route with:

```tsx
          { index: true, element: <RequireAccount><HomePage /></RequireAccount> },
```

Delete `frontend/src/FoundationPage.tsx` (`git rm src/FoundationPage.tsx`). In `frontend/src/routes.test.tsx`, change the home test's assertion to:

```tsx
  expect(await screen.findByRole("heading", { level: 1, name: "Home" })).toBeInTheDocument();
```

- [ ] **Step 6: Run the tests**

Run: `npx vitest run src/pages/HomePage.test.tsx src/lib/months.test.ts src/routes.test.tsx`
Expected: PASS: 6 Home tests, 3 month tests, 2 route tests. The malformed-balance test logs the caught error; the spy keeps it quiet.

- [ ] **Step 7: Run the suite, typecheck and commit**

Run: `npm test && npm run typecheck`
Expected: all pass.

```bash
git add ../docs/dev-notes/checkpoint-c.md src/lib/months.ts src/lib/months.test.ts src/app src/pages src/routes.tsx src/routes.test.tsx
git rm src/FoundationPage.tsx
git commit -m "phase-c/8a: add the Home route

Co-Authored-By: Claude <claude@anthropic.com>"
```

---

### Task 8b: `/send` Send money (brief step 8, SCREENS.md 4.2)

**Files:**
- Create: `frontend/src/pages/SendPage.tsx`, `frontend/src/app/RecipientField.tsx`
- Modify: `frontend/src/app/queries.ts` (Q7, `invalidateAccountReads`), `frontend/src/routes.tsx`
- Test: `frontend/src/pages/SendPage.test.tsx`

**Interfaces:**
- Consumes: `useMoneyRequest`, `OutcomePanel`, `RejectedNote`, `FieldName` (Task 7); `runRequest`, `Transaction` (`src/lib/api.ts`); `useDisplayedBalance`, `useBalanceStore` (Task 6); `useFreezeReason` (Task 5); `readAccount`, `readAccounts`, `queryKeys`, `useWalletQuery`, `useRequiredAccount`, `isUuid` (Task 4); `ReceiptLinkState` (Task 8a); `checkAmount`, `formatMoney` (`src/lib/money.ts`); Phase B `Dialog`, `DescriptionList`, `AmountInput`, `AccountPicker`, `Field`, `TextInput`, `Button`, `buttonClasses`, `IdText`, `InlineAlert`, `Spinner`, `PageHeader`.
- Produces:
  - `queryKeys.recipients(accountId)`, `readRecipients(api, accountId)` (Q7, limit 5).
  - `invalidateAccountReads(queryClient, accountId): Promise<void>`. It invalidates balance, history, summary, recipients and notifications for one account; top-ups reuse it.
  - `Recipient = { id: string; name: string | null }` and `RecipientField({ accountId, value, onChange, error })` (`src/app/RecipientField.tsx`).
  - `SendPage`, routed at `/send` under `RequireAccount`.

- [ ] **Step 1: Write the failing Send tests**

Create `frontend/src/pages/SendPage.test.tsx`:

```tsx
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { expect, test, vi } from "vitest";
import { createMockDb } from "../mocks/db";
import { FIXTURE_IDS } from "../mocks/fixtures";
import { errorBody } from "../mocks/handlers";
import { readAttempts } from "../outcome/sessionAttempts";
import { renderApp } from "../test/renderApp";

const L1 = "GET /api/loadgen/status";
const SEND = /^Send RM.250\.00$/;

/** Records the ID of every T1 request, then lets the mock API answer it. */
const recordTransferIds = (ids: string[]) =>
  http.post("*/api/transfers", async ({ request }) => {
    const body: unknown = await request.clone().json();
    if (typeof body === "object" && body !== null && "id" in body) ids.push(String(body.id));
    return undefined;
  });

const chooseDaniel = async () => {
  const picker = await screen.findByLabelText("Choose an account");
  await within(picker).findByRole("option", { name: /Daniel Tan/ });
  fireEvent.change(picker, { target: { value: FIXTURE_IDS.daniel } });
};

const fillAndReview = async (amount = "250") => {
  await chooseDaniel();
  await screen.findByText("Balance RM 1,250.00");
  fireEvent.change(screen.getByLabelText("Amount"), { target: { value: amount } });
  fireEvent.click(screen.getByRole("button", { name: "Review" }));
  return screen.findByRole("dialog", { name: "Review transfer" });
};

test("normal: review, send, then Transfer sent with the new balance and a receipt link", async () => {
  const db = createMockDb();
  renderApp({ path: "/send", db });
  const dialog = await fillAndReview();
  expect(within(dialog).getByText("Daniel Tan")).toBeInTheDocument();
  expect(within(dialog).getByText("RM 250.00")).toBeInTheDocument();
  fireEvent.click(within(dialog).getByRole("button", { name: SEND }));
  expect(await screen.findByText("Transfer sent")).toBeInTheDocument();
  expect(screen.getByText("New balance RM 1,000.00")).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "View receipt" }).getAttribute("href")).toMatch(/^\/activity\/[0-9a-f-]{36}$/);
  expect(db.getAccount(FIXTURE_IDS.aisyah, "primary")?.balance).toBe("1000.0000");
});

test("client checks run before review, and nothing is sent", async () => {
  const { requests } = renderApp({ path: "/send" });
  await screen.findByText("Balance RM 1,250.00");
  fireEvent.click(screen.getByRole("button", { name: "Review" }));
  expect(await screen.findByText("Choose who to send money to.")).toBeInTheDocument();
  expect(screen.getByText("Enter an amount.")).toBeInTheDocument();
  await chooseDaniel();
  fireEvent.change(screen.getByLabelText("Amount"), { target: { value: "1250.01" } });
  fireEvent.click(screen.getByRole("button", { name: "Review" }));
  expect(await screen.findByText("Not enough money in this account. Lower the amount or top up first.")).toBeInTheDocument();
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  expect(requests.some((entry) => entry.startsWith("POST"))).toBe(false);
});

test("recent recipients are chips; the active account is excluded from the picker", async () => {
  renderApp({ path: "/send" });
  fireEvent.click(await screen.findByRole("button", { name: "Mei Ling Wong" }));
  expect(screen.getByRole("button", { name: "Mei Ling Wong" })).toHaveAttribute("aria-pressed", "true");
  expect(screen.getByText(/Sending to Mei Ling Wong/)).toBeInTheDocument();
  const picker = screen.getByLabelText("Choose an account");
  await within(picker).findByRole("option", { name: /Daniel Tan/ });
  expect(within(picker).queryByRole("option", { name: /Aisyah Rahman/ })).not.toBeInTheDocument();
});

test("a pasted ID is checked with A2 on blur", async () => {
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
  renderApp({ path: "/send" });
  await screen.findByText("Balance RM 1,250.00");
  const input = screen.getByLabelText("Paste an account ID");
  fireEvent.change(input, { target: { value: "0f0e0d0c-0b0a-4908-8706-050403020100" } });
  fireEvent.blur(input);
  expect(await screen.findByText("No account with that ID. Check the ID and try again.")).toBeInTheDocument();
  fireEvent.change(input, { target: { value: FIXTURE_IDS.aisyah } });
  fireEvent.blur(input);
  expect(await screen.findByText("You can't send money to the account it comes from. Choose another recipient.")).toBeInTheDocument();
  fireEvent.change(input, { target: { value: FIXTURE_IDS.ravi } });
  fireEvent.blur(input);
  expect(await screen.findByText(/Sending to Ravi Kumar/)).toBeInTheDocument();
});

test("a server rejection lands on the field and the form stays", async () => {
  renderApp({
    path: "/send",
    overrides: [http.post("*/api/transfers", () => HttpResponse.json(errorBody("INSUFFICIENT_FUNDS", "no"), { status: 422 }))],
  });
  fireEvent.click(within(await fillAndReview()).getByRole("button", { name: SEND }));
  expect(await screen.findByText("Not enough money in this account. Lower the amount or top up first.")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Review" })).toBeInTheDocument();
  expect(readAttempts(FIXTURE_IDS.aisyah)).toEqual([]);
});

test("slow: a loading state, then sent", async () => {
  renderApp({ path: "/send", scenario: "slow", slowMs: 150, timeoutMs: 1000 });
  fireEvent.click(within(await fillAndReview()).getByRole("button", { name: SEND }));
  expect(await screen.findByText(/^Sending RM.250\.00$/)).toBeInTheDocument();
  expect(await screen.findByText("Transfer sent", {}, { timeout: 3000 })).toBeInTheDocument();
});

test("timeout: Status unknown, then Check status finds nothing, then Send again reuses the same ID", async () => {
  const ids: string[] = [];
  const { setScenario } = renderApp({ path: "/send", overrides: [recordTransferIds(ids)] });
  const dialog = await fillAndReview();
  setScenario("timeout");
  fireEvent.click(within(dialog).getByRole("button", { name: SEND }));
  expect(await screen.findByText("Status unknown")).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Send again" })).not.toBeInTheDocument();
  expect(readAttempts(FIXTURE_IDS.aisyah)).toMatchObject([{ state: "unknown" }]);

  setScenario("normal");
  fireEvent.click(screen.getByRole("button", { name: "Check status" }));
  expect(await screen.findByText("Not sent")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Send again" }));
  fireEvent.click(within(await screen.findByRole("dialog", { name: "Review transfer" })).getByRole("button", { name: SEND }));
  expect(await screen.findByText("Transfer sent")).toBeInTheDocument();
  expect(ids).toHaveLength(2);
  expect(ids[1]).toBe(ids[0]);
  expect(readAttempts(FIXTURE_IDS.aisyah)).toEqual([]);
});

test("network-error: Status unknown with Check status", async () => {
  const { setScenario } = renderApp({ path: "/send" });
  const dialog = await fillAndReview();
  setScenario("network-error");
  fireEvent.click(within(dialog).getByRole("button", { name: SEND }));
  expect(await screen.findByText("Status unknown")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Check status" })).toBeEnabled();
});

test("db-unavailable: Transfer failed, No money moved", async () => {
  renderApp({ path: "/send", scenario: "db-unavailable" });
  fireEvent.click(within(await fillAndReview()).getByRole("button", { name: SEND }));
  expect(await screen.findByText("Transfer failed")).toBeInTheDocument();
  expect(screen.getByText("No money moved.")).toBeInTheDocument();
});

test("upstream-unavailable: Transfer failed with the account check message", async () => {
  renderApp({ path: "/send", scenario: "upstream-unavailable" });
  fireEvent.click(within(await fillAndReview()).getByRole("button", { name: SEND }));
  expect(await screen.findByText("No money moved. The account check couldn't run.")).toBeInTheDocument();
});

test("replica-lag: the balance keeps the value from the transfer response", async () => {
  renderApp({ path: "/send", scenario: "replica-lag" });
  fireEvent.click(within(await fillAndReview()).getByRole("button", { name: SEND }));
  expect(await screen.findByText("New balance RM 1,000.00")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Send another" }));
  // Q2 refetches after the write and answers 1250.00 with an older updated_at: ignored.
  await new Promise((resolve) => setTimeout(resolve, 150));
  expect(screen.getByText("Balance RM 1,000.00")).toBeInTheDocument();
});

test("run-active: Review is disabled with the reason and nothing but L1 is requested", async () => {
  const { requests } = renderApp({ path: "/send", scenario: "run-active" });
  expect(await screen.findByText(/An experiment run is in progress/)).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Review" })).toBeDisabled();
  expect(screen.getAllByText("Paused while an experiment run is in progress.").length).toBeGreaterThan(0);
  expect(requests.every((entry) => entry === L1)).toBe(true);
});

test("a transfer in flight when a run starts still finishes and shows its outcome (SCREENS.md 1.6.4)", async () => {
  const { setScenario, requests } = renderApp({ path: "/send", scenario: "slow", slowMs: 400, timeoutMs: 2000, intervals: { runStatusMs: 50 } });
  fireEvent.click(within(await fillAndReview()).getByRole("button", { name: SEND }));
  await waitFor(() => expect(requests).toContain("POST /api/transfers"));
  setScenario("run-active");
  expect(await screen.findByText(/An experiment run is in progress/)).toBeInTheDocument();
  expect(await screen.findByText("Transfer sent", {}, { timeout: 3000 })).toBeInTheDocument();
  expect(requests.filter((entry) => entry === "POST /api/transfers")).toHaveLength(1);
});

test("a malformed balance hits the route error boundary (CC-040)", async () => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  const account = createMockDb().getAccount(FIXTURE_IDS.aisyah, "replica");
  renderApp({ path: "/send", overrides: [http.get("*/api/query/accounts/:id", () => HttpResponse.json({ ...account, balance: "12abc" }))] });
  expect(await screen.findByRole("heading", { name: "This page stopped working." })).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "Wallet" })).toBeInTheDocument();
});
```

Run: `npx vitest run src/pages/SendPage.test.tsx`
Expected: FAIL. `/send` renders "Page not found.", so no "Balance" helper appears.

- [ ] **Step 2: Add Q7 and the invalidation helper**

Add to `queryKeys` in `frontend/src/app/queries.ts`:

```ts
  recipients: (accountId: string) => ["recipients", accountId] as const,
```

and append (add `import type { QueryClient } from "@tanstack/react-query";` at the top):

```ts
/** Q7: the 5 most recent recipients, as chips on /send. */
export const readRecipients = (api: ApiClient, accountId: string) =>
  runRead({ method: "GET", path: `/api/query/accounts/${accountId}/recipients?limit=5` }, () =>
    api.GET("/api/query/accounts/{account_id}/recipients", { params: { path: { account_id: accountId }, query: { limit: 5 } } }),
  );

/**
 * After a write: every read of this account is stale. While frozen the queries are disabled,
 * so invalidating only marks them; they fetch once when the run ends (SCREENS.md 1.6).
 */
export const invalidateAccountReads = async (queryClient: QueryClient, accountId: string): Promise<void> => {
  await Promise.all(["balance", "history", "summary", "recipients", "notifications"].map((prefix) => queryClient.invalidateQueries({ queryKey: [prefix, accountId] })));
};
```

- [ ] **Step 3: Write the recipient field**

Create `frontend/src/app/RecipientField.tsx`:

```tsx
import { useQueryClient } from "@tanstack/react-query";
import { CircleAlert } from "lucide-react";
import { useId, useState } from "react";
import { IdText } from "../components/data/IdText";
import { AccountPicker } from "../components/forms/AccountPicker";
import { Field } from "../components/forms/Field";
import { TextInput } from "../components/forms/TextInput";
import { cn } from "../lib/cn";
import { isUuid } from "../lib/ids";
import { ReadError } from "../lib/reads";
import { rejectionFor } from "../outcome/messages";
import { useApi } from "./ApiContext";
import { queryKeys, readAccount, readAccounts, readRecipients } from "./queries";
import { useFreezeReason } from "./runStatus";
import { useWalletQuery } from "./useWalletQuery";

export type Recipient = { id: string; name: string | null };

const SAME_ACCOUNT = rejectionFor("transfer", "SAME_ACCOUNT").message;

export type RecipientFieldProps = { accountId: string; value: Recipient | null; onChange: (recipient: Recipient) => void; error?: string };

/**
 * SCREENS.md 4.2.1: recent recipients as chips, an account picker, and a pasted ID checked with
 * A2 on blur. The active account is never offered.
 */
export const RecipientField = ({ accountId, value, onChange, error }: RecipientFieldProps) => {
  const api = useApi();
  const queryClient = useQueryClient();
  const freezeReason = useFreezeReason();
  const errorId = useId();
  const [pasted, setPasted] = useState("");
  const [pasteNote, setPasteNote] = useState<{ error?: string; helper?: string }>({});

  const recent = useWalletQuery({ queryKey: queryKeys.recipients(accountId), queryFn: () => readRecipients(api, accountId) });
  const accounts = useWalletQuery({ queryKey: queryKeys.accounts(), queryFn: () => readAccounts(api) });
  const chips = (recent.data?.items ?? []).filter((item) => item.account_id !== accountId);
  const options = (accounts.data?.items ?? []).filter((item) => item.id !== accountId).map((item) => ({ id: item.id, ownerName: item.owner_name }));

  const checkPasted = async () => {
    const id = pasted.trim();
    if (id === "") return setPasteNote({});
    if (!isUuid(id)) return setPasteNote({ error: "Enter a full account ID." });
    if (id === accountId) return setPasteNote({ error: SAME_ACCOUNT });
    // No lookups during a run (SCREENS.md 1.6); the server checks the ID when the run is over.
    if (freezeReason !== null) return setPasteNote({ helper: freezeReason });
    try {
      const account = await queryClient.fetchQuery({ queryKey: queryKeys.account(id), queryFn: () => readAccount(api, id) });
      setPasteNote({});
      onChange({ id, name: account.owner_name });
    } catch (caught) {
      if (caught instanceof ReadError && caught.status === 404) {
        setPasteNote({ error: "No account with that ID. Check the ID and try again." });
        return;
      }
      console.warn("Recipient check failed; the server checks the ID again on send", caught);
      setPasteNote({ helper: "Can't check this ID right now. The service checks it again when you send." });
      onChange({ id, name: null });
    }
  };

  return (
    <fieldset className="flex flex-col gap-sm" aria-describedby={error ? errorId : undefined}>
      <legend className="pb-xs text-label-md text-fg">Recipient</legend>
      {chips.length > 0 ? (
        <div role="group" aria-label="Recent recipients" className="flex flex-wrap gap-xs">
          {chips.map((chip) => {
            const pressed = value?.id === chip.account_id;
            return (
              <button
                key={chip.account_id}
                type="button"
                aria-pressed={pressed}
                onClick={() => onChange({ id: chip.account_id, name: chip.owner_name })}
                className={cn(
                  "inline-flex h-control-sm items-center rounded-full border px-sm text-label-md transition-colors duration-150",
                  pressed ? "border-accent bg-accent-subtle text-accent-text" : "border-border-input bg-surface text-fg hover:bg-muted",
                )}
              >
                {chip.owner_name}
              </button>
            );
          })}
        </div>
      ) : null}
      <Field label="Choose an account">
        {(control) => (
          <AccountPicker
            {...control}
            accounts={options}
            value={options.some((option) => option.id === value?.id) ? (value?.id ?? "") : ""}
            onChange={(id) => onChange({ id, name: options.find((option) => option.id === id)?.ownerName ?? null })}
          />
        )}
      </Field>
      <Field label="Paste an account ID" error={pasteNote.error} helper={pasteNote.helper}>
        {(control) => (
          <TextInput
            {...control}
            value={pasted}
            onChange={(event) => setPasted(event.target.value)}
            onBlur={() => void checkPasted()}
            autoComplete="off"
            spellCheck={false}
          />
        )}
      </Field>
      {value ? (
        <p className="flex flex-wrap items-center gap-xs text-body-md text-fg">
          Sending to {value.name ?? "an account that could not be checked"} <IdText id={value.id} name="Recipient ID" />
        </p>
      ) : null}
      {error ? (
        <p id={errorId} className="flex items-start gap-xs text-body-sm text-danger-fg">
          <CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
          <span>{error}</span>
        </p>
      ) : null}
    </fieldset>
  );
};
```

- [ ] **Step 4: Write the Send page and route it**

Create `frontend/src/pages/SendPage.tsx`:

```tsx
import { useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { Link } from "react-router";
import type { components } from "../api/schema";
import { useRequiredAccount } from "../app/activeAccount";
import { useApi } from "../app/ApiContext";
import { useBalanceStore, useDisplayedBalance } from "../app/balances";
import { invalidateAccountReads } from "../app/queries";
import type { ReceiptLinkState } from "../app/receiptState";
import { RecipientField, type Recipient } from "../app/RecipientField";
import { useFreezeReason } from "../app/runStatus";
import { Button, buttonClasses } from "../components/actions/Button";
import { DescriptionList } from "../components/data/DescriptionList";
import { IdText } from "../components/data/IdText";
import { Dialog } from "../components/disclosure/Dialog";
import { InlineAlert } from "../components/feedback/InlineAlert";
import { Spinner } from "../components/feedback/Spinner";
import { AmountInput } from "../components/forms/AmountInput";
import { Field } from "../components/forms/Field";
import { TextInput } from "../components/forms/TextInput";
import { PageHeader } from "../components/layout/PageHeader";
import { runRequest, type Transaction } from "../lib/api";
import { checkAmount, formatMoney } from "../lib/money";
import { rejectionFor, SENT_TITLE, type FieldName } from "../outcome/messages";
import { OutcomePanel, RejectedNote } from "../outcome/OutcomePanel";
import { useMoneyRequest } from "../outcome/useMoneyRequest";

type Transfer = components["schemas"]["Transfer"];
type TransferDraft = { recipient: Recipient; amount: string; reference: string | null };
type TransferSent = { receipt: Transaction; balanceAfter: string | null; updatedAt: string | null };
type Errors = Partial<Record<FieldName, string>>;

const FORM_STATES = new Set(["editing", "reviewing", "submitting", "rejected"]);

/** SCREENS.md 4.2: move money from the active account to another account. */
export const SendPage = () => {
  const api = useApi();
  const queryClient = useQueryClient();
  const balances = useBalanceStore();
  const { accountId, account } = useRequiredAccount();
  const shown = useDisplayedBalance(accountId);
  const freezeReason = useFreezeReason();
  const [recipient, setRecipient] = useState<Recipient | null>(null);
  const [amount, setAmount] = useState("");
  const [reference, setReference] = useState("");
  const [errors, setErrors] = useState<Errors>({});

  const money = useMoneyRequest<TransferDraft, Transfer, TransferSent>({
    kind: "transfer",
    accountId,
    submit: (draft, id) =>
      runRequest({ method: "POST", path: "/api/transfers", transactionId: id, expectedId: id }, () =>
        api.POST("/api/transfers", { body: { id, from_account_id: accountId, to_account_id: draft.recipient.id, amount: draft.amount, reference: draft.reference } }),
      ),
    toSent: (draft, data) => ({
      receipt: {
        id: data.id,
        kind: "transfer",
        from_account_id: data.from_account_id,
        from_name: account?.owner_name ?? null,
        to_account_id: data.to_account_id,
        to_name: draft.recipient.name ?? "",
        amount: data.amount,
        reference: data.reference,
        created_at: data.created_at,
      },
      balanceAfter: data.from_balance_after,
      updatedAt: data.updated_at,
    }),
    fromTransaction: (_draft, transaction) => ({ receipt: transaction, balanceAfter: null, updatedAt: null }),
    describe: (draft) => ({ amount: draft.amount, counterpartyName: draft.recipient.name, counterpartyId: draft.recipient.id, reference: draft.reference }),
    onSent: (sent) => {
      // Read-your-writes (SCREENS.md 1.7.2): the response is newer than any replica read.
      if (sent.balanceAfter !== null && sent.updatedAt !== null) balances.record(accountId, { balance: sent.balanceAfter, updatedAt: sent.updatedAt });
      void invalidateAccountReads(queryClient, accountId);
    },
  });
  const { state } = money;

  // A rejection's field error shows until the person edits the form again.
  const serverErrors: Errors = state.status === "rejected" && state.rejection.field ? { [state.rejection.field]: state.rejection.message } : {};
  const shownErrors = { ...serverErrors, ...errors };
  const edited = () => {
    if (state.status === "rejected") money.edit();
  };

  /** Client-side checks before review (SCREENS.md 4.2). The server repeats every check. */
  const review = (event: FormEvent) => {
    event.preventDefault();
    if (freezeReason !== null) return;
    const next: Errors = {};
    if (!recipient) next.recipient = "Choose who to send money to.";
    else if (recipient.id === accountId) next.recipient = rejectionFor("transfer", "SAME_ACCOUNT").message;
    const checked = checkAmount(amount, { balance: shown.balance });
    if (!checked.ok) next.amount = checked.message;
    if (reference.length > 140) next.reference = "Use 140 characters or fewer.";
    setErrors(next);
    if (!recipient || !checked.ok || Object.keys(next).length > 0) return;
    const trimmed = reference.trim();
    money.review({ recipient, amount: checked.apiAmount, reference: trimmed === "" ? null : trimmed });
  };

  const startAnother = () => {
    setRecipient(null);
    setAmount("");
    setReference("");
    setErrors({});
    money.reset();
  };

  const draft = state.status === "reviewing" ? state.draft : null;

  return (
    <div className="mx-auto flex max-w-form flex-col gap-md">
      <PageHeader title="Send money" />
      {FORM_STATES.has(state.status) ? (
        <form onSubmit={review} noValidate className="flex flex-col gap-md">
          <RecipientField
            accountId={accountId}
            value={recipient}
            onChange={(next) => {
              setRecipient(next);
              setErrors((current) => {
                const next = { ...current };
                delete next.recipient;
                return next;
              });
              edited();
            }}
            error={shownErrors.recipient}
          />
          <Field label="Amount" error={shownErrors.amount} helper={shown.balance === null ? "Balance unavailable" : `Balance ${formatMoney(shown.balance)}`}>
            {(control) => (
              <AmountInput
                {...control}
                value={amount}
                onValueChange={(value) => {
                  setAmount(value);
                  edited();
                }}
              />
            )}
          </Field>
          <Field label="Reference (optional)" error={shownErrors.reference} helper="Up to 140 characters.">
            {(control) => (
              <TextInput
                {...control}
                value={reference}
                maxLength={140}
                onChange={(event) => {
                  setReference(event.target.value);
                  edited();
                }}
              />
            )}
          </Field>
          <div>
            <Button type="submit" loading={state.status === "submitting"} disabled={freezeReason !== null} disabledReason={freezeReason ?? undefined}>
              Review
            </Button>
          </div>
        </form>
      ) : (
        <OutcomePanel
          kind="transfer"
          state={state}
          onCheck={() => void money.check()}
          onReset={state.status === "sent" ? startAnother : money.reset}
          onSendAgain={() => {
            if (state.status === "not_sent") money.review(state.draft);
          }}
          renderSent={(sent, id) => {
            const linkState: ReceiptLinkState = { knownSent: true, receipt: sent.receipt };
            const newBalance = sent.balanceAfter ?? shown.balance;
            return (
              <InlineAlert
                variant="success"
                title={SENT_TITLE.transfer}
                announce
                actions={
                  <>
                    <Link to={`/activity/${id}`} state={linkState} className={buttonClasses("secondary")}>
                      View receipt
                    </Link>
                    <Button variant="ghost" onClick={startAnother}>
                      Send another
                    </Button>
                  </>
                }
              >
                <p>{`${formatMoney(sent.receipt.amount)} to ${sent.receipt.to_name || "the recipient"}.`}</p>
                <p>{newBalance === null ? "New balance unavailable." : `New balance ${formatMoney(newBalance)}`}</p>
              </InlineAlert>
            );
          }}
        />
      )}
      {state.status === "submitting" ? (
        <p role="status" className="flex items-center gap-xs text-body-md text-fg">
          <Spinner />
          {`Sending ${formatMoney(state.draft.amount)}`}
        </p>
      ) : null}
      {state.status === "rejected" ? <RejectedNote rejection={state.rejection} debug={state.debug} /> : null}
      <Dialog
        open={state.status === "reviewing"}
        onClose={money.back}
        title="Review transfer"
        footer={
          draft ? (
            <>
              <Button variant="secondary" onClick={money.back}>
                Back
              </Button>
              <Button onClick={() => void money.send()} disabled={freezeReason !== null} disabledReason={freezeReason ?? undefined}>
                {`Send ${formatMoney(draft.amount)}`}
              </Button>
            </>
          ) : null
        }
      >
        {draft ? (
          <DescriptionList
            items={[
              { label: "From", value: <span className="flex flex-wrap items-center gap-xs">{account?.owner_name ?? "Active account"} <IdText id={accountId} name="Account ID" /></span> },
              { label: "To", value: <span className="flex flex-wrap items-center gap-xs">{draft.recipient.name ?? "Unchecked account"} <IdText id={draft.recipient.id} name="Recipient ID" /></span> },
              { label: "Amount", value: formatMoney(draft.amount) },
              { label: "Reference", value: draft.reference ?? "None" },
            ]}
          />
        ) : null}
      </Dialog>
    </div>
  );
};
```

In `frontend/src/routes.tsx`, import `SendPage` and add after the index route:

```tsx
          { path: "send", element: <RequireAccount><SendPage /></RequireAccount> },
```

- [ ] **Step 5: Run the tests**

Run: `npx vitest run src/pages/SendPage.test.tsx`
Expected: PASS, 14 tests. The dialog's "Daniel Tan" text also appears in the picker option (as "Daniel Tan (9e2d7a…d913)"), so the test scopes it `within(dialog)`. If `within(dialog)` finds nothing, check that the `Dialog` stub in `setup.ts` sets `open`, because jsdom hides the content of a closed `<dialog>`.

- [ ] **Step 6: Run the suite, typecheck and commit**

Run: `npm test && npm run typecheck`
Expected: all pass.

```bash
git add src/app/queries.ts src/app/RecipientField.tsx src/pages/SendPage.tsx src/pages/SendPage.test.tsx src/routes.tsx
git commit -m "phase-c/8b: add the Send money route with the shared outcome model

Co-Authored-By: Claude <claude@anthropic.com>"
```

---

### Task 8c: `/topup` Top up (brief step 8, SCREENS.md 4.3)

**Files:**
- Create: `frontend/src/pages/TopUpPage.tsx`
- Modify: `frontend/src/routes.tsx`
- Test: `frontend/src/pages/TopUpPage.test.tsx`

**Interfaces:**
- Consumes: everything `SendPage` uses (Task 8b), plus `TOPUP_CAP_SEN` from `src/lib/money.ts` and `invalidateAccountReads`.
- Produces: `TopUpPage`, routed at `/topup` under `RequireAccount`.

- [ ] **Step 1: Write the failing Top up tests**

Create `frontend/src/pages/TopUpPage.test.tsx`:

```tsx
import { fireEvent, screen, within } from "@testing-library/react";
import { expect, test } from "vitest";
import { createMockDb } from "../mocks/db";
import { FIXTURE_IDS } from "../mocks/fixtures";
import { renderApp } from "../test/renderApp";

const ADD = /^Add RM.500\.00$/;

const fillAndReview = async (amount = "500") => {
  // The balance arrives only after L1 has answered, so Review is enabled by then.
  await screen.findByText("Balance RM 1,250.00");
  fireEvent.change(screen.getByLabelText("Amount"), { target: { value: amount } });
  fireEvent.click(screen.getByRole("button", { name: "Review" }));
  return screen.findByRole("dialog", { name: "Review top-up" });
};

test("normal: review, add, then Top-up added with the new balance", async () => {
  const db = createMockDb();
  renderApp({ path: "/topup", db });
  const dialog = await fillAndReview();
  expect(within(dialog).getByText("Aisyah Rahman")).toBeInTheDocument();
  fireEvent.click(within(dialog).getByRole("button", { name: ADD }));
  expect(await screen.findByText("Top-up added")).toBeInTheDocument();
  expect(screen.getByText("New balance RM 1,750.00")).toBeInTheDocument();
  expect(db.getAccount(FIXTURE_IDS.aisyah, "primary")?.balance).toBe("1750.0000");
});

test("the RM 10,000.00 cap is checked before review", async () => {
  renderApp({ path: "/topup" });
  expect(await screen.findByText("Max RM 10,000.00 per top-up")).toBeInTheDocument();
  await screen.findByText("Balance RM 1,250.00");
  fireEvent.change(screen.getByLabelText("Amount"), { target: { value: "10000.01" } });
  fireEvent.click(screen.getByRole("button", { name: "Review" }));
  expect(await screen.findByText("Top-ups are limited to RM 10,000.00. Lower the amount.")).toBeInTheDocument();
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
});

test("slow: a loading state, then added", async () => {
  renderApp({ path: "/topup", scenario: "slow", slowMs: 150, timeoutMs: 1000 });
  fireEvent.click(within(await fillAndReview()).getByRole("button", { name: ADD }));
  expect(await screen.findByText(/^Adding RM.500\.00$/)).toBeInTheDocument();
  expect(await screen.findByText("Top-up added", {}, { timeout: 3000 })).toBeInTheDocument();
});

test("db-unavailable: Top-up failed, No money moved", async () => {
  renderApp({ path: "/topup", scenario: "db-unavailable" });
  fireEvent.click(within(await fillAndReview()).getByRole("button", { name: ADD }));
  expect(await screen.findByText("Top-up failed")).toBeInTheDocument();
  expect(screen.getByText("No money moved.")).toBeInTheDocument();
});

test("upstream-unavailable does not touch top-ups, which never call the Account Service (CC-026)", async () => {
  renderApp({ path: "/topup", scenario: "upstream-unavailable" });
  fireEvent.click(within(await fillAndReview()).getByRole("button", { name: ADD }));
  expect(await screen.findByText("Top-up added")).toBeInTheDocument();
});

test.each(["timeout", "network-error"] as const)("%s: Status unknown; a check that finds nothing offers Top up again", async (scenario) => {
  const { setScenario } = renderApp({ path: "/topup" });
  const dialog = await fillAndReview();
  setScenario(scenario);
  fireEvent.click(within(dialog).getByRole("button", { name: ADD }));
  expect(await screen.findByText("Status unknown")).toBeInTheDocument();
  setScenario("normal");
  fireEvent.click(screen.getByRole("button", { name: "Check status" }));
  expect(await screen.findByText("The service has no record of this top-up, so no money moved. You can top up again.")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Top up again" })).toBeInTheDocument();
});

test("replica-lag: the balance keeps the value from the top-up response", async () => {
  renderApp({ path: "/topup", scenario: "replica-lag" });
  fireEvent.click(within(await fillAndReview()).getByRole("button", { name: ADD }));
  expect(await screen.findByText("New balance RM 1,750.00")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Top up again" }));
  await new Promise((resolve) => setTimeout(resolve, 150));
  expect(screen.getByText("Balance RM 1,750.00")).toBeInTheDocument();
});

test("run-active: Review is disabled with the reason and nothing but L1 is requested", async () => {
  const { requests } = renderApp({ path: "/topup", scenario: "run-active" });
  expect(await screen.findByText(/An experiment run is in progress/)).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Review" })).toBeDisabled();
  expect(requests.every((entry) => entry === "GET /api/loadgen/status")).toBe(true);
});
```

Run: `npx vitest run src/pages/TopUpPage.test.tsx`
Expected: FAIL. `/topup` renders "Page not found."

- [ ] **Step 2: Write the Top up page and route it**

Create `frontend/src/pages/TopUpPage.tsx`:

```tsx
import { useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { Link } from "react-router";
import type { components } from "../api/schema";
import { useRequiredAccount } from "../app/activeAccount";
import { useApi } from "../app/ApiContext";
import { useBalanceStore, useDisplayedBalance } from "../app/balances";
import { invalidateAccountReads } from "../app/queries";
import type { ReceiptLinkState } from "../app/receiptState";
import { useFreezeReason } from "../app/runStatus";
import { Button, buttonClasses } from "../components/actions/Button";
import { DescriptionList } from "../components/data/DescriptionList";
import { IdText } from "../components/data/IdText";
import { Dialog } from "../components/disclosure/Dialog";
import { InlineAlert } from "../components/feedback/InlineAlert";
import { Spinner } from "../components/feedback/Spinner";
import { AmountInput } from "../components/forms/AmountInput";
import { Field } from "../components/forms/Field";
import { PageHeader } from "../components/layout/PageHeader";
import { runRequest, type Transaction } from "../lib/api";
import { checkAmount, formatMoney, TOPUP_CAP_SEN } from "../lib/money";
import { SENT_TITLE } from "../outcome/messages";
import { OutcomePanel, RejectedNote } from "../outcome/OutcomePanel";
import { useMoneyRequest } from "../outcome/useMoneyRequest";

type TopUp = components["schemas"]["TopUp"];
type TopUpDraft = { amount: string };
type TopUpSent = { receipt: Transaction; balanceAfter: string | null; updatedAt: string | null };

const FORM_STATES = new Set(["editing", "reviewing", "submitting", "rejected"]);

/** SCREENS.md 4.3: add money to the active account, with the same outcome model as sending. */
export const TopUpPage = () => {
  const api = useApi();
  const queryClient = useQueryClient();
  const balances = useBalanceStore();
  const { accountId, account } = useRequiredAccount();
  const shown = useDisplayedBalance(accountId);
  const freezeReason = useFreezeReason();
  const [amount, setAmount] = useState("");
  const [amountError, setAmountError] = useState<string | undefined>();

  const money = useMoneyRequest<TopUpDraft, TopUp, TopUpSent>({
    kind: "topup",
    accountId,
    submit: (draft, id) =>
      runRequest({ method: "POST", path: "/api/topups", transactionId: id, expectedId: id }, () =>
        api.POST("/api/topups", { body: { id, account_id: accountId, amount: draft.amount } }),
      ),
    toSent: (_draft, data) => ({
      receipt: {
        id: data.id,
        kind: "topup",
        from_account_id: null,
        from_name: null,
        to_account_id: data.account_id,
        to_name: account?.owner_name ?? "",
        amount: data.amount,
        reference: null,
        created_at: data.created_at,
      },
      balanceAfter: data.balance_after,
      updatedAt: data.updated_at,
    }),
    fromTransaction: (_draft, transaction) => ({ receipt: transaction, balanceAfter: null, updatedAt: null }),
    describe: (draft) => ({ amount: draft.amount, counterpartyName: null, counterpartyId: null, reference: null }),
    onSent: (sent) => {
      // Read-your-writes (SCREENS.md 1.7.3): balance_after and updated_at from T2 (G1).
      if (sent.balanceAfter !== null && sent.updatedAt !== null) balances.record(accountId, { balance: sent.balanceAfter, updatedAt: sent.updatedAt });
      void invalidateAccountReads(queryClient, accountId);
    },
  });
  const { state } = money;
  const serverError = state.status === "rejected" && state.rejection.field === "amount" ? state.rejection.message : undefined;

  const review = (event: FormEvent) => {
    event.preventDefault();
    if (freezeReason !== null) return;
    const checked = checkAmount(amount, { capSen: TOPUP_CAP_SEN });
    setAmountError(checked.ok ? undefined : checked.message);
    if (checked.ok) money.review({ amount: checked.apiAmount });
  };

  const startAnother = () => {
    setAmount("");
    setAmountError(undefined);
    money.reset();
  };

  const draft = state.status === "reviewing" ? state.draft : null;

  return (
    <div className="mx-auto flex max-w-form flex-col gap-md">
      <PageHeader title="Top up" />
      {FORM_STATES.has(state.status) ? (
        <form onSubmit={review} noValidate className="flex flex-col gap-md">
          <p className="text-body-md text-fg-muted">{shown.balance === null ? "Balance unavailable" : `Balance ${formatMoney(shown.balance)}`}</p>
          <Field label="Amount" error={amountError ?? serverError} helper="Max RM 10,000.00 per top-up">
            {(control) => (
              <AmountInput
                {...control}
                value={amount}
                onValueChange={(value) => {
                  setAmount(value);
                  if (state.status === "rejected") money.edit();
                }}
              />
            )}
          </Field>
          <div>
            <Button type="submit" loading={state.status === "submitting"} disabled={freezeReason !== null} disabledReason={freezeReason ?? undefined}>
              Review
            </Button>
          </div>
        </form>
      ) : (
        <OutcomePanel
          kind="topup"
          state={state}
          onCheck={() => void money.check()}
          onReset={state.status === "sent" ? startAnother : money.reset}
          onSendAgain={() => {
            if (state.status === "not_sent") money.review(state.draft);
          }}
          renderSent={(sent, id) => {
            const linkState: ReceiptLinkState = { knownSent: true, receipt: sent.receipt };
            const newBalance = sent.balanceAfter ?? shown.balance;
            return (
              <InlineAlert
                variant="success"
                title={SENT_TITLE.topup}
                announce
                actions={
                  <>
                    <Link to={`/activity/${id}`} state={linkState} className={buttonClasses("secondary")}>
                      View receipt
                    </Link>
                    <Button variant="ghost" onClick={startAnother}>
                      Top up again
                    </Button>
                  </>
                }
              >
                <p>{`${formatMoney(sent.receipt.amount)} added.`}</p>
                <p>{newBalance === null ? "New balance unavailable." : `New balance ${formatMoney(newBalance)}`}</p>
              </InlineAlert>
            );
          }}
        />
      )}
      {state.status === "submitting" ? (
        <p role="status" className="flex items-center gap-xs text-body-md text-fg">
          <Spinner />
          {`Adding ${formatMoney(state.draft.amount)}`}
        </p>
      ) : null}
      {state.status === "rejected" ? <RejectedNote rejection={state.rejection} debug={state.debug} /> : null}
      <Dialog
        open={state.status === "reviewing"}
        onClose={money.back}
        title="Review top-up"
        footer={
          draft ? (
            <>
              <Button variant="secondary" onClick={money.back}>
                Back
              </Button>
              <Button onClick={() => void money.send()} disabled={freezeReason !== null} disabledReason={freezeReason ?? undefined}>
                {`Add ${formatMoney(draft.amount)}`}
              </Button>
            </>
          ) : null
        }
      >
        {draft ? (
          <DescriptionList
            items={[
              { label: "Account", value: <span className="flex flex-wrap items-center gap-xs">{account?.owner_name ?? "Active account"} <IdText id={accountId} name="Account ID" /></span> },
              { label: "Amount", value: formatMoney(draft.amount) },
            ]}
          />
        ) : null}
      </Dialog>
    </div>
  );
};
```

In `frontend/src/routes.tsx`, import `TopUpPage` and add after the `send` route:

```tsx
          { path: "topup", element: <RequireAccount><TopUpPage /></RequireAccount> },
```

The "Top up again" button name appears in two states: the sent alert (a ghost button that starts a fresh form) and the not-sent alert (`SEND_AGAIN.topup`, which reopens review with the same ID). They are never on screen together.

- [ ] **Step 3: Run the tests**

Run: `npx vitest run src/pages/TopUpPage.test.tsx`
Expected: PASS, 9 tests.

- [ ] **Step 4: Run the suite, typecheck and commit**

Run: `npm test && npm run typecheck`
Expected: all pass.

```bash
git add src/pages/TopUpPage.tsx src/pages/TopUpPage.test.tsx src/routes.tsx
git commit -m "phase-c/8c: add the Top up route

Co-Authored-By: Claude <claude@anthropic.com>"
```

---

### Task 8d: `/activity` Activity (brief step 8, SCREENS.md 4.4)

**Files:**
- Create: `frontend/src/pages/ActivityPage.tsx`, `frontend/src/app/SessionAttempts.tsx`
- Modify: `frontend/src/app/queries.ts` (Q4), `frontend/src/components/forms/TextInput.tsx` (allow `type="date"`), `frontend/src/components/data/StatusBadge.tsx` (`not_sent`), `frontend/src/components/data/data.test.tsx`, `frontend/src/routes.tsx`
- Test: `frontend/src/pages/ActivityPage.test.tsx`

**Interfaces:**
- Consumes: `historyColumns`, `ReceiptLinkState` (Task 8a); `invalidateAccountReads` (Task 8b); `useSessionAttempts`, `upsertAttempt`, `removeAttempt`, `SessionAttempt`, `NOT_SENT_MESSAGE`, `STILL_UNREACHABLE` (Task 7); `runCheck` (Task 7); `todayKl`, `monthStart` (Task 8a); `useFreezeReason`, `useRunStatus` (Task 5); Phase B `Tabs`, `DataTable`, `Pagination`, `Dialog`, `Field`, `TextInput`, `Button`, `buttonClasses`, `StatusBadge`, `IdText`, `Timestamp`, `PageHeader`, `useToast`.
- Produces:
  - `queryKeys.transaction(id)`, `readTransaction(api, id)` (Q4 on the replica).
  - `StatusKind` gains `"not_sent"` (label "Not sent"). `TextInput` accepts `type="date"`.
  - `SessionAttempts({ accountId })`, the "This session" list (SCREENS.md 2.4), which renders nothing when empty.
  - `ActivityPage`, routed at `/activity` under `RequireAccount`.

- [ ] **Step 1: Write the failing tests**

Add a row to the `StatusBadge` table in `frontend/src/components/data/data.test.tsx`:

```ts
  ["not_sent", "Not sent"],
```

Create `frontend/src/pages/ActivityPage.test.tsx`:

```tsx
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { expect, test } from "vitest";
import { FIXTURE_IDS } from "../mocks/fixtures";
import { readAttempts, upsertAttempt, type SessionAttempt } from "../outcome/sessionAttempts";
import { renderApp } from "../test/renderApp";

const SEEDED_ID = "00000000-0000-4000-8000-000000000001";
const MISSING_ID = "0f0e0d0c-0b0a-4908-8706-050403020100";

const attempt = (id: string, state: SessionAttempt["state"]): SessionAttempt => ({
  id,
  kind: "transfer",
  amount: "120.00",
  counterpartyName: "Daniel Tan",
  counterpartyId: FIXTURE_IDS.daniel,
  reference: null,
  state,
  message: state === "failed" ? "Transfer failed. No money moved." : "The service didn't confirm this request.",
  at: "2026-09-26T10:00:00.000Z",
});

const rowsIn = async (name: string) => {
  const table = await screen.findByRole("table", { name });
  await within(table).findAllByRole("link");
  return within(table).getAllByRole("row").length - 1;
};

test("history pages 20 rows at a time; Previous uses the cursor stack", async () => {
  renderApp({ path: "/activity" });
  expect(await rowsIn("All transactions")).toBe(20);
  fireEvent.click(screen.getByRole("button", { name: "Next" }));
  await waitFor(async () => expect(await rowsIn("All transactions")).toBe(4));
  expect(screen.getByRole("button", { name: "Next" })).toBeDisabled();
  fireEvent.click(screen.getByRole("button", { name: "Previous" }));
  await waitFor(async () => expect(await rowsIn("All transactions")).toBe(20));
  expect(screen.getByRole("button", { name: "Previous" })).toBeDisabled();
});

test("Money in shows received transfers and top-ups only, and changing tabs resets the pages", async () => {
  renderApp({ path: "/activity" });
  await rowsIn("All transactions");
  fireEvent.click(screen.getByRole("button", { name: "Next" }));
  fireEvent.click(screen.getByRole("tab", { name: "Money in" }));
  const table = await screen.findByRole("table", { name: "Money in" });
  await within(table).findAllByRole("link");
  expect(within(table).queryByText("Sent")).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Previous" })).toBeDisabled();
});

test("filtered tabs have their own empty messages", async () => {
  renderApp({ path: "/activity", activeAccountId: FIXTURE_IDS.hana });
  expect(await screen.findByText("No transactions yet")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("tab", { name: "Money out" }));
  expect(await screen.findByText("No money out yet")).toBeInTheDocument();
});

test("the session list shows failed and unknown attempts; Check status resolves them", async () => {
  upsertAttempt(FIXTURE_IDS.aisyah, attempt(MISSING_ID, "unknown"));
  upsertAttempt(FIXTURE_IDS.aisyah, attempt(SEEDED_ID, "unknown"));
  upsertAttempt(FIXTURE_IDS.aisyah, attempt("11111111-1111-4111-8111-111111111111", "failed"));
  renderApp({ path: "/activity" });
  const section = await screen.findByRole("region", { name: "This session" });
  expect(within(section).getAllByRole("listitem")).toHaveLength(3);
  expect(within(section).getAllByRole("button", { name: "Check status" })).toHaveLength(2);

  // Newest first: the failed attempt, then the seeded ID, then the missing ID.
  // The seeded ID exists on the primary: it was sent, so it leaves the list.
  const [seeded, missing] = within(section).getAllByRole("button", { name: "Check status" });
  fireEvent.click(seeded as HTMLElement);
  await waitFor(() => expect(readAttempts(FIXTURE_IDS.aisyah).some((item) => item.id === SEEDED_ID)).toBe(false));

  // The missing ID has no record: Not sent.
  fireEvent.click(missing as HTMLElement);
  expect(await within(section).findByText("Not sent")).toBeInTheDocument();
  expect(readAttempts(FIXTURE_IDS.aisyah).find((item) => item.id === MISSING_ID)?.state).toBe("not_sent");
});

test("search opens the receipt through Q4, exact IDs only", async () => {
  const { router } = renderApp({ path: "/activity" });
  const input = await screen.findByLabelText("Transaction ID");
  await rowsIn("All transactions");
  fireEvent.change(input, { target: { value: "3f2a9c" } });
  fireEvent.click(screen.getByRole("button", { name: "Open receipt" }));
  expect(await screen.findByText("Enter a full transaction ID.")).toBeInTheDocument();
  fireEvent.change(input, { target: { value: MISSING_ID } });
  fireEvent.click(screen.getByRole("button", { name: "Open receipt" }));
  expect(await screen.findByText("No transaction with that ID.")).toBeInTheDocument();
  fireEvent.change(input, { target: { value: SEEDED_ID } });
  fireEvent.click(screen.getByRole("button", { name: "Open receipt" }));
  await waitFor(() => expect(router.state.location.pathname).toBe(`/activity/${SEEDED_ID}`));
});

test("export is a plain link to Q6 with this month's dates, and checks the range", async () => {
  renderApp({ path: "/activity" });
  fireEvent.click(await screen.findByRole("button", { name: "Export CSV" }));
  const dialog = await screen.findByRole("dialog", { name: "Export CSV" });
  expect(within(dialog).getByText("Exports up to 10,000 rows. Narrow the dates if you need more.")).toBeInTheDocument();
  const link = within(dialog).getByRole("link", { name: "Download CSV" });
  expect(link.getAttribute("href")).toMatch(new RegExp(`^/api/query/accounts/${FIXTURE_IDS.aisyah}/export\\.csv\\?from=\\d{4}-\\d{2}-01&to=\\d{4}-\\d{2}-\\d{2}$`));
  fireEvent.change(within(dialog).getByLabelText("From"), { target: { value: "2030-01-01" } });
  expect(within(dialog).getByText("The end date must be on or after the start date.")).toBeInTheDocument();
  expect(within(dialog).queryByRole("link", { name: "Download CSV" })).not.toBeInTheDocument();
});

test("during a run nothing but L1 is requested, and search and Check status are disabled", async () => {
  upsertAttempt(FIXTURE_IDS.aisyah, attempt(MISSING_ID, "unknown"));
  const { requests } = renderApp({ path: "/activity", scenario: "run-active" });
  expect(await screen.findByText(/An experiment run is in progress/)).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Open receipt" })).toBeDisabled();
  expect(screen.getByRole("button", { name: "Check status" })).toBeDisabled();
  expect(requests.every((entry) => entry === "GET /api/loadgen/status")).toBe(true);
});
```

Run: `npx vitest run src/pages/ActivityPage.test.tsx src/components/data/data.test.tsx`
Expected: FAIL. `/activity` renders "Page not found.", and `StatusBadge` has no `not_sent` kind.

- [ ] **Step 2: Extend the badge, the text input and the queries**

In `frontend/src/components/data/StatusBadge.tsx`, add `Ban` to the `lucide-react` import, change `StatusKind` to:

```ts
export type StatusKind = "sent" | "received" | "topup" | "failed" | "unknown" | "not_sent";
```

and add to `STATUS`:

```ts
  not_sent: { label: "Not sent", icon: Ban, classes: "bg-muted text-fg" },
```

In `frontend/src/components/forms/TextInput.tsx`, change the `type` union to `"text" | "search" | "email" | "date"`.

Add to `queryKeys` in `frontend/src/app/queries.ts`:

```ts
  transaction: (id: string) => ["transaction", id] as const,
```

and append:

```ts
/** Q4: one transaction from the replica (search, receipt). */
export const readTransaction = (api: ApiClient, id: string) =>
  runRead({ method: "GET", path: `/api/query/transactions/${id}` }, () =>
    api.GET("/api/query/transactions/{transaction_id}", { params: { path: { transaction_id: id } } }),
  );
```

- [ ] **Step 3: Write the session list**

Create `frontend/src/app/SessionAttempts.tsx`:

```tsx
import { useQueryClient } from "@tanstack/react-query";
import { useId, useState } from "react";
import { Button } from "../components/actions/Button";
import { IdText } from "../components/data/IdText";
import { StatusBadge } from "../components/data/StatusBadge";
import { Timestamp } from "../components/data/Timestamp";
import { useToast } from "../components/feedback/Toast";
import { runCheck } from "../lib/api";
import { formatMoney } from "../lib/money";
import { NOT_SENT_MESSAGE, STILL_UNREACHABLE } from "../outcome/messages";
import { removeAttempt, upsertAttempt, useSessionAttempts, type SessionAttempt } from "../outcome/sessionAttempts";
import { useApi } from "./ApiContext";
import { invalidateAccountReads } from "./queries";
import { useFreezeReason } from "./runStatus";

const describe = (attempt: SessionAttempt): string =>
  attempt.kind === "topup" ? "Top-up" : `Transfer to ${attempt.counterpartyName ?? "an account that could not be checked"}`;

/**
 * "This session" (SCREENS.md 2.4): failed and unknown attempts, kept across reloads. An
 * unknown attempt keeps its Check status; a check that finds it moves it into the history.
 */
export const SessionAttempts = ({ accountId }: { accountId: string }) => {
  const api = useApi();
  const queryClient = useQueryClient();
  const toast = useToast();
  const freezeReason = useFreezeReason();
  const attempts = useSessionAttempts(accountId);
  const headingId = useId();
  const [checking, setChecking] = useState<string | null>(null);

  if (attempts.length === 0) return null;

  const check = async (attempt: SessionAttempt) => {
    if (freezeReason !== null || checking !== null) return;
    setChecking(attempt.id);
    try {
      const { outcome } = await runCheck(api, attempt.id);
      if (outcome.state === "sent") {
        removeAttempt(accountId, attempt.id);
        void invalidateAccountReads(queryClient, accountId);
        toast.show(`${attempt.kind === "topup" ? "Top-up" : "Transfer"} found. It is in your history now.`);
      } else if (outcome.state === "not_sent") {
        upsertAttempt(accountId, { ...attempt, state: "not_sent", message: NOT_SENT_MESSAGE[attempt.kind] });
      } else {
        upsertAttempt(accountId, { ...attempt, message: STILL_UNREACHABLE });
      }
    } catch (error) {
      console.error("Check status failed unexpectedly; the attempt stays unknown", error);
      upsertAttempt(accountId, { ...attempt, message: STILL_UNREACHABLE });
    } finally {
      setChecking(null);
    }
  };

  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-sm">
      <h2 id={headingId} className="text-label-lg text-fg">
        This session
      </h2>
      <ul className="flex flex-col divide-y divide-border rounded-lg border border-border bg-surface">
        {attempts.map((attempt) => (
          <li key={attempt.id} className="flex flex-col gap-xs p-md">
            <div className="flex flex-wrap items-center justify-between gap-sm">
              <span className="flex flex-wrap items-center gap-sm">
                <StatusBadge kind={attempt.state} />
                <span className="text-label-lg text-fg">{describe(attempt)}</span>
              </span>
              <span className="text-label-lg tabular-nums text-fg">{formatMoney(attempt.amount)}</span>
            </div>
            <p className="text-body-md text-fg">{attempt.message}</p>
            <p className="flex flex-wrap items-center gap-xs text-body-sm text-fg-muted">
              <Timestamp iso={attempt.at} />
              <IdText id={attempt.id} name="Transaction ID" />
            </p>
            {attempt.state === "unknown" ? (
              <div>
                <Button
                  variant="secondary"
                  size="sm"
                  loading={checking === attempt.id}
                  disabled={freezeReason !== null}
                  disabledReason={freezeReason ?? undefined}
                  onClick={() => void check(attempt)}
                >
                  Check status
                </Button>
              </div>
            ) : null}
          </li>
        ))}
      </ul>
    </section>
  );
};
```

- [ ] **Step 4: Write the Activity page and route it**

Create `frontend/src/pages/ActivityPage.tsx`:

```tsx
import { useQueryClient } from "@tanstack/react-query";
import { Download } from "lucide-react";
import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router";
import { useRequiredAccount } from "../app/activeAccount";
import { useApi } from "../app/ApiContext";
import { historyColumns } from "../app/history";
import { queryKeys, readHistory, readTransaction } from "../app/queries";
import type { ReceiptLinkState } from "../app/receiptState";
import { useFreezeReason, useRunStatus } from "../app/runStatus";
import { SessionAttempts } from "../app/SessionAttempts";
import { useWalletQuery } from "../app/useWalletQuery";
import { Button, buttonClasses } from "../components/actions/Button";
import { DataTable } from "../components/data/DataTable";
import { Dialog } from "../components/disclosure/Dialog";
import { Tabs } from "../components/disclosure/Tabs";
import { Field } from "../components/forms/Field";
import { TextInput } from "../components/forms/TextInput";
import { PageHeader } from "../components/layout/PageHeader";
import { Pagination } from "../components/layout/Pagination";
import { isUuid } from "../lib/ids";
import { monthStart, todayKl } from "../lib/months";
import { ReadError } from "../lib/reads";

const PAGE_SIZE = 20;

/** SCREENS.md 4.4.3 and G10: All, Money in (received and top-ups), Money out (sent). */
const FILTERS = [
  { id: "all", label: "All", caption: "All transactions", direction: null, empty: "No transactions yet" },
  { id: "in", label: "Money in", caption: "Money in", direction: "in", empty: "No money in yet" },
  { id: "out", label: "Money out", caption: "Money out", direction: "out", empty: "No money out yet" },
] as const;
type Filter = (typeof FILTERS)[number];

/** One tab's table. Its cursor stack lives here, so a new tab starts again at page one. */
const HistoryPanel = ({ accountId, filter }: { accountId: string; filter: Filter }) => {
  const api = useApi();
  const { running } = useRunStatus();
  const [cursors, setCursors] = useState<Array<string | null>>([null]);
  const cursor = cursors[cursors.length - 1] ?? null;
  const page = useWalletQuery({
    queryKey: queryKeys.history(accountId, filter.id, cursor, PAGE_SIZE),
    queryFn: () => readHistory(api, accountId, { direction: filter.direction, cursor, limit: PAGE_SIZE }),
  });
  const next = page.data?.next_cursor ?? null;
  return (
    <div className="flex flex-col gap-sm">
      {running ? <p className="text-body-sm text-fg-muted">Paused during experiment run</p> : null}
      <DataTable
        caption={filter.caption}
        columns={historyColumns}
        rows={page.data?.items ?? []}
        rowKey={(row) => row.id}
        state={page.data ? "ready" : page.isError ? "error" : "loading"}
        emptyMessage={filter.empty}
        errorMessage="Can't load this history. Try again in a moment."
        skeletonRows={5}
      />
      <Pagination
        hasPrevious={cursors.length > 1}
        hasNext={next !== null}
        onPrevious={() => setCursors((stack) => stack.slice(0, -1))}
        onNext={() => {
          if (next !== null) setCursors((stack) => [...stack, next]);
        }}
      />
    </div>
  );
};

/** Exact-ID search: opens the receipt through Q4 (SCREENS.md 4.4.4). */
const SearchForm = () => {
  const api = useApi();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const freezeReason = useFreezeReason();
  const [value, setValue] = useState("");
  const [error, setError] = useState<string | undefined>();
  const [searching, setSearching] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (freezeReason !== null) return;
    const id = value.trim();
    if (!isUuid(id)) {
      setError("Enter a full transaction ID.");
      return;
    }
    setSearching(true);
    try {
      const receipt = await queryClient.fetchQuery({ queryKey: queryKeys.transaction(id), queryFn: () => readTransaction(api, id) });
      setError(undefined);
      const state: ReceiptLinkState = { knownSent: true, receipt };
      void navigate(`/activity/${id}`, { state });
    } catch (caught) {
      const notFound = caught instanceof ReadError && caught.status === 404;
      if (!notFound) console.warn("Transaction search failed", caught);
      setError(notFound ? "No transaction with that ID." : "Can't search right now. Try again in a moment.");
    } finally {
      setSearching(false);
    }
  };

  return (
    <form role="search" onSubmit={(event) => void submit(event)} className="flex flex-col gap-sm">
      <Field label="Transaction ID" helper="Paste a full transaction ID." error={error}>
        {(control) => <TextInput {...control} type="search" value={value} onChange={(event) => setValue(event.target.value)} autoComplete="off" spellCheck={false} />}
      </Field>
      <div>
        <Button type="submit" variant="secondary" loading={searching} disabled={freezeReason !== null} disabledReason={freezeReason ?? undefined}>
          Open receipt
        </Button>
      </div>
    </form>
  );
};

/** A dialog with from and to dates; the download is a plain link to Q6 (SCREENS.md 4.4). */
const ExportControl = ({ accountId }: { accountId: string }) => {
  const freezeReason = useFreezeReason();
  const [open, setOpen] = useState(false);
  const today = todayKl(new Date());
  const [from, setFrom] = useState(monthStart(today.slice(0, 7)));
  const [to, setTo] = useState(today);
  const badRange = from === "" || to === "" || from > to;
  const href = `/api/query/accounts/${accountId}/export.csv?${new URLSearchParams({ from, to }).toString()}`;

  return (
    <>
      <Button variant="secondary" onClick={() => setOpen(true)}>
        <Download aria-hidden className="size-4" />
        Export CSV
      </Button>
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title="Export CSV"
        footer={
          <>
            <Button variant="secondary" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            {freezeReason !== null || badRange ? (
              <Button disabled disabledReason={freezeReason ?? undefined}>
                Download CSV
              </Button>
            ) : (
              <a href={href} download className={buttonClasses("primary")} onClick={() => setOpen(false)}>
                Download CSV
              </a>
            )}
          </>
        }
      >
        <p className="text-body-md text-fg-muted">Exports up to 10,000 rows. Narrow the dates if you need more.</p>
        <Field label="From">{(control) => <TextInput {...control} type="date" value={from} max={to} onChange={(event) => setFrom(event.target.value)} />}</Field>
        <Field label="To" error={from !== "" && to !== "" && from > to ? "The end date must be on or after the start date." : undefined}>
          {(control) => <TextInput {...control} type="date" value={to} min={from} onChange={(event) => setTo(event.target.value)} />}
        </Field>
      </Dialog>
    </>
  );
};

/** SCREENS.md 4.4: browse, search and export history. */
export const ActivityPage = () => {
  const { accountId } = useRequiredAccount();
  const [tab, setTab] = useState<string>("all");
  return (
    <div className="mx-auto flex max-w-table flex-col gap-lg">
      <PageHeader title="Activity" action={<ExportControl accountId={accountId} />} />
      <SessionAttempts accountId={accountId} />
      <SearchForm />
      <Tabs
        label="Filter transactions"
        value={tab}
        onChange={setTab}
        items={FILTERS.map((filter) => ({ id: filter.id, label: filter.label, panel: <HistoryPanel key={filter.id} accountId={accountId} filter={filter} /> }))}
      />
    </div>
  );
};
```

In `frontend/src/routes.tsx`, import `ActivityPage` and add after the `topup` route:

```tsx
          { path: "activity", element: <RequireAccount><ActivityPage /></RequireAccount> },
```

- [ ] **Step 5: Run the tests**

Run: `npx vitest run src/pages/ActivityPage.test.tsx src/components/data/data.test.tsx`
Expected: PASS: 7 Activity tests and the badge test with its new row.

- [ ] **Step 6: Run the suite, typecheck and commit**

Run: `npm test && npm run typecheck`
Expected: all pass.

```bash
git add src/app src/pages src/components/data src/components/forms/TextInput.tsx src/routes.tsx
git commit -m "phase-c/8d: add the Activity route with tabs, search, export and the session list

Co-Authored-By: Claude <claude@anthropic.com>"
```

---

### Task 8e: `/activity/:id` Receipt (brief step 8, SCREENS.md 4.5)

**Files:**
- Create: `frontend/src/pages/ReceiptPage.tsx`
- Modify: `frontend/src/app/queries.ts` (T3 as a read), `frontend/src/components/data/StatusBadge.tsx` (`completed`), `frontend/src/components/data/data.test.tsx`, `frontend/src/routes.tsx`
- Test: `frontend/src/pages/ReceiptPage.test.tsx`

**Interfaces:**
- Consumes: `isReceiptLinkState` (Task 8a); `readTransaction`, `queryKeys.transaction` (Task 8d); `useSessionAttempts` (Task 7); `useFreezeReason` (Task 5); `isUuid`, `ReadError`, `useWalletQuery`, `useRequiredAccount` (Task 4); Phase B `DescriptionList`, `StatusBadge`, `AmountText`, `IdText`, `Timestamp`, `InlineAlert`, `Skeleton`, `Button`, `PageHeader`.
- Produces:
  - `queryKeys.transactionPrimary(id)`, `readTransactionPrimary(api, id)` (T3 as a read, for an unknown session attempt).
  - `StatusKind` gains `"completed"` (label "Completed"). Every `transactions` row is a committed movement (contract rule 3).
  - `ReceiptPage`, routed at `/activity/:id` under `RequireAccount`.

- [ ] **Step 1: Write the failing tests**

Add a row to the `StatusBadge` table in `frontend/src/components/data/data.test.tsx`:

```ts
  ["completed", "Completed"],
```

Create `frontend/src/pages/ReceiptPage.test.tsx`:

```tsx
import { fireEvent, screen, within } from "@testing-library/react";
import { expect, test } from "vitest";
import type { ReceiptLinkState } from "../app/receiptState";
import { createMockDb } from "../mocks/db";
import { FIXTURE_IDS } from "../mocks/fixtures";
import { upsertAttempt } from "../outcome/sessionAttempts";
import { renderApp } from "../test/renderApp";

const SEEDED_RECEIVED = "00000000-0000-4000-8000-000000000001";
const NEW_ID = "7f1c2b3a-4d5e-4f60-8a71-b2c3d4e5f607";
const CATCHING_UP = "This receipt isn't available yet. The records are still catching up.";
const L1 = "GET /api/loadgen/status";

const transferInto = (db: ReturnType<typeof createMockDb>) => {
  const result = db.transfer({ id: NEW_ID, from_account_id: FIXTURE_IDS.aisyah, to_account_id: FIXTURE_IDS.daniel, amount: "250.00", reference: "Rent" });
  if (!result.ok) throw new Error("setup transfer failed");
  return result.body;
};

test("a receipt from Q4 shows every field, signed for the active account", async () => {
  renderApp({ path: `/activity/${SEEDED_RECEIVED}` });
  expect(screen.getByRole("heading", { level: 1, name: "Receipt" })).toBeInTheDocument();
  expect(await screen.findByText("+RM 120.00")).toBeInTheDocument();
  expect(screen.getByText("Received")).toBeInTheDocument();
  expect(screen.getByText("Completed")).toBeInTheDocument();
  expect(screen.getByText("Daniel Tan")).toBeInTheDocument();
  expect(screen.getByText("Dinner")).toBeInTheDocument();
  expect(screen.getByText(SEEDED_RECEIVED)).toBeInTheDocument();
});

test("route state from the outcome screen is used without a request", async () => {
  const db = createMockDb();
  const body = transferInto(db);
  const state: ReceiptLinkState = {
    knownSent: true,
    receipt: { id: NEW_ID, kind: "transfer", from_account_id: FIXTURE_IDS.aisyah, from_name: "Aisyah Rahman", to_account_id: FIXTURE_IDS.daniel, to_name: "Daniel Tan", amount: body.amount, reference: "Rent", created_at: body.created_at },
  };
  const { requests } = renderApp({ path: `/activity/${NEW_ID}`, state, db });
  expect(await screen.findByText("-RM 250.00")).toBeInTheDocument();
  expect(requests.some((entry) => entry.includes("/transactions/"))).toBe(false);
});

test("a transaction known to be sent but missing from the replica says it is catching up", async () => {
  const db = createMockDb();
  db.setReplicaPaused(true);
  transferInto(db);
  const { setScenario } = renderApp({ path: `/activity/${NEW_ID}`, state: { knownSent: true }, db, scenario: "replica-lag" });
  expect(await screen.findByText(CATCHING_UP)).toBeInTheDocument();
  setScenario("normal");
  fireEvent.click(screen.getByRole("button", { name: "Check again" }));
  expect(await screen.findByText("-RM 250.00")).toBeInTheDocument();
});

test("an ID nobody knows was sent is simply not found", async () => {
  renderApp({ path: "/activity/0f0e0d0c-0b0a-4908-8706-050403020100" });
  expect(await screen.findByText("No transaction with that ID.")).toBeInTheDocument();
  expect(screen.queryByText(CATCHING_UP)).not.toBeInTheDocument();
});

test("a malformed ID is not found without any request", async () => {
  const { requests } = renderApp({ path: "/activity/not-an-id" });
  expect(await screen.findByText("No transaction with that ID.")).toBeInTheDocument();
  expect(requests.filter((entry) => entry !== L1).every((entry) => !entry.includes("/transactions/"))).toBe(true);
});

test("an unknown session attempt is looked up with T3 on the primary, never the replica", async () => {
  const db = createMockDb();
  db.setReplicaPaused(true);
  transferInto(db);
  upsertAttempt(FIXTURE_IDS.aisyah, {
    id: NEW_ID,
    kind: "transfer",
    amount: "250.00",
    counterpartyName: "Daniel Tan",
    counterpartyId: FIXTURE_IDS.daniel,
    reference: "Rent",
    state: "unknown",
    message: "m",
    at: "2026-09-26T10:00:00.000Z",
  });
  const { requests } = renderApp({ path: `/activity/${NEW_ID}`, db, scenario: "replica-lag" });
  const amount = await screen.findByText("-RM 250.00");
  expect(within(amount.closest("dl") as HTMLElement).getByText("Rent")).toBeInTheDocument();
  expect(requests).toContain(`GET /api/transactions/${NEW_ID}`);
  expect(requests).not.toContain(`GET /api/query/transactions/${NEW_ID}`);
});
```

Run: `npx vitest run src/pages/ReceiptPage.test.tsx src/components/data/data.test.tsx`
Expected: FAIL. `/activity/:id` renders "Page not found.", and `StatusBadge` has no `completed` kind.

- [ ] **Step 2: Extend the badge and the queries**

In `frontend/src/components/data/StatusBadge.tsx`, add `CircleCheck` to the `lucide-react` import, add `"completed"` to `StatusKind`, and add to `STATUS`:

```ts
  completed: { label: "Completed", icon: CircleCheck, classes: "bg-success-bg text-success-fg" },
```

Add to `queryKeys` in `frontend/src/app/queries.ts`:

```ts
  transactionPrimary: (id: string) => ["transaction-primary", id] as const,
```

and append:

```ts
/**
 * T3 as a read, for a receipt of an unknown session attempt (SCREENS.md 4.5). It asks the
 * primary, because a lagging replica would wrongly say "not found" (SCREENS.md 2.1.2).
 */
export const readTransactionPrimary = (api: ApiClient, id: string) =>
  runRead({ method: "GET", path: `/api/transactions/${id}` }, () => api.GET("/api/transactions/{transaction_id}", { params: { path: { transaction_id: id } } }));
```

- [ ] **Step 3: Write the Receipt page and route it**

Create `frontend/src/pages/ReceiptPage.tsx`:

```tsx
import type { ReactNode } from "react";
import { Link, useLocation, useParams } from "react-router";
import { useRequiredAccount } from "../app/activeAccount";
import { useApi } from "../app/ApiContext";
import { queryKeys, readTransaction, readTransactionPrimary } from "../app/queries";
import { isReceiptLinkState } from "../app/receiptState";
import { useFreezeReason } from "../app/runStatus";
import { useWalletQuery } from "../app/useWalletQuery";
import { Button } from "../components/actions/Button";
import { AmountText } from "../components/data/AmountText";
import { DescriptionList } from "../components/data/DescriptionList";
import { IdText } from "../components/data/IdText";
import { StatusBadge } from "../components/data/StatusBadge";
import { Timestamp } from "../components/data/Timestamp";
import { InlineAlert } from "../components/feedback/InlineAlert";
import { Skeleton } from "../components/feedback/Skeleton";
import { PageHeader } from "../components/layout/PageHeader";
import type { Transaction } from "../lib/api";
import { isUuid } from "../lib/ids";
import { ReadError } from "../lib/reads";
import { useSessionAttempts } from "../outcome/sessionAttempts";

const NOT_FOUND = "No transaction with that ID.";

const Party = ({ name, id }: { name: string; id: string | null }) => (
  <span className="flex flex-wrap items-center gap-xs">
    <span>{name}</span>
    {id ? <IdText id={id} name="Account ID" /> : null}
  </span>
);

/** SCREENS.md 4.5 content: type, status, amount signed for the active account, parties, reference, time, ID. */
const ReceiptView = ({ transaction, accountId }: { transaction: Transaction; accountId: string }) => {
  const type = transaction.kind === "topup" ? "topup" : transaction.from_account_id === accountId ? "sent" : "received";
  const involved = transaction.from_account_id === accountId || transaction.to_account_id === accountId;
  return (
    <DescriptionList
      items={[
        { label: "Type", value: <StatusBadge kind={type} /> },
        { label: "Status", value: <StatusBadge kind="completed" /> },
        {
          label: "Amount",
          value: <AmountText amount={transaction.amount} direction={involved ? (type === "sent" ? "out" : "in") : undefined} className="text-metric-md" />,
        },
        { label: "From", value: transaction.from_account_id ? <Party name={transaction.from_name ?? "Unknown account"} id={transaction.from_account_id} /> : "Top-up" },
        { label: "To", value: <Party name={transaction.to_name} id={transaction.to_account_id} /> },
        { label: "Reference", value: transaction.reference ?? "None" },
        { label: "Time", value: <Timestamp iso={transaction.created_at} /> },
        { label: "Transaction ID", value: <IdText id={transaction.id} name="Transaction ID" /> },
      ]}
    />
  );
};

/**
 * SCREENS.md 4.5: route state from the outcome screen if present, otherwise Q4, and T3 for an
 * unknown session attempt. A Q4 404 for a transaction known to be sent means replica lag.
 */
export const ReceiptPage = () => {
  const api = useApi();
  const { id = "" } = useParams();
  const location = useLocation();
  const { accountId } = useRequiredAccount();
  const freezeReason = useFreezeReason();
  const attempts = useSessionAttempts(accountId);

  const valid = isUuid(id);
  const linkState = isReceiptLinkState(location.state) ? location.state : null;
  const fromState = linkState?.receipt?.id === id ? linkState.receipt : undefined;
  const unknownAttempt = attempts.some((attempt) => attempt.id === id && attempt.state === "unknown");

  const replica = useWalletQuery({ queryKey: queryKeys.transaction(id), queryFn: () => readTransaction(api, id), enabled: valid && !fromState && !unknownAttempt });
  const primary = useWalletQuery({
    queryKey: queryKeys.transactionPrimary(id),
    queryFn: () => readTransactionPrimary(api, id),
    enabled: valid && !fromState && unknownAttempt,
  });
  const source = unknownAttempt ? primary : replica;
  const transaction = fromState ?? source.data;
  const notFound = source.error instanceof ReadError && source.error.status === 404;

  const checkAgain = (
    <Button variant="secondary" onClick={() => void source.refetch()} loading={source.isFetching} disabled={freezeReason !== null} disabledReason={freezeReason ?? undefined}>
      Check again
    </Button>
  );

  let body: ReactNode;
  if (!valid) body = <p className="text-body-md text-fg">{NOT_FOUND}</p>;
  else if (transaction) body = <ReceiptView transaction={transaction} accountId={accountId} />;
  else if (notFound && linkState?.knownSent && !unknownAttempt)
    body = (
      <InlineAlert variant="info" title="Not available yet" actions={checkAgain}>
        This receipt isn't available yet. The records are still catching up.
      </InlineAlert>
    );
  else if (notFound) body = <p className="text-body-md text-fg">{NOT_FOUND}</p>;
  else if (source.isError)
    body = (
      <InlineAlert variant="warning" title="Can't load this receipt" actions={checkAgain}>
        The service didn't answer. Try again in a moment.
      </InlineAlert>
    );
  else body = <Skeleton className="h-control-md w-full" />;

  return (
    <div className="mx-auto flex max-w-form flex-col gap-md">
      <PageHeader
        title="Receipt"
        action={
          <Link to="/activity" className="text-label-md text-accent-text underline underline-offset-2">
            Back to activity
          </Link>
        }
      />
      {body}
    </div>
  );
};
```

In `frontend/src/routes.tsx`, import `ReceiptPage` and add after the `activity` route:

```tsx
          { path: "activity/:id", element: <RequireAccount><ReceiptPage /></RequireAccount> },
```

- [ ] **Step 4: Run the tests**

Run: `npx vitest run src/pages/ReceiptPage.test.tsx src/components/data/data.test.tsx`
Expected: PASS: 6 receipt tests and the badge tests. "Daniel Tan" appears in both the receipt and the account picker option ("Daniel Tan (9e2d7a…d913)"), but only the receipt's `<span>` holds exactly "Daniel Tan", so `getByText` finds one element.

- [ ] **Step 5: Run the suite, typecheck and commit**

Run: `npm test && npm run typecheck`
Expected: all pass.

```bash
git add src/app/queries.ts src/pages/ReceiptPage.tsx src/pages/ReceiptPage.test.tsx src/components/data src/routes.tsx
git commit -m "phase-c/8e: add the Receipt route with the replica-lag message

Co-Authored-By: Claude <claude@anthropic.com>"
```

---

### Task 8f: `/notifications` Notifications (brief step 8, SCREENS.md 4.6)

**Files:**
- Create: `frontend/src/lib/relativeTime.ts`, `frontend/src/pages/NotificationsPage.tsx`
- Modify: `frontend/src/app/queries.ts` (N2 page), `frontend/src/routes.tsx`
- Test: `frontend/src/lib/relativeTime.test.ts`, `frontend/src/pages/NotificationsPage.test.tsx`

**Interfaces:**
- Consumes: `runRead`, `useWalletQuery`, `useRequiredAccount`, `queryKeys` (Task 4); `useFreezeReason`, `useRunStatus` (Task 5); `ReceiptLinkState` (Task 8a); Phase B `AmountText`, `Button`, `EmptyState`, `InlineAlert`, `Pagination`, `PageHeader`, `Skeleton`, `useToast`.
- Produces:
  - `formatRelative(iso: string, now: Date): string` (`src/lib/relativeTime.ts`), used only in the notification list (SCREENS.md 1.3.3).
  - `queryKeys.notifications(accountId, cursor)` (under the `["notifications", accountId]` prefix, so it is invalidated with the bell), `readNotifications(api, accountId, cursor)` (N2, limit 20).
  - `NotificationsPage`, routed at `/notifications` under `RequireAccount`.

- [ ] **Step 1: Write the failing relative time tests, then the helper**

Create `frontend/src/lib/relativeTime.test.ts`:

```ts
// @vitest-environment node
import { expect, test, vi } from "vitest";
import { formatRelative } from "./relativeTime";

const now = new Date("2026-09-26T12:00:00Z");

test.each([
  ["2026-09-26T12:00:00Z", "now"],
  ["2026-09-26T11:58:00Z", "2 minutes ago"],
  ["2026-09-26T09:00:00Z", "3 hours ago"],
  ["2026-09-25T10:00:00Z", "yesterday"],
  ["2026-09-16T12:00:00Z", "last week"],
])("%s is %s", (iso, expected) => {
  expect(formatRelative(iso, now)).toBe(expected);
});

test("a malformed time is logged and shown as Unknown time", () => {
  const logged = vi.spyOn(console, "error").mockImplementation(() => undefined);
  expect(formatRelative("soon", now)).toBe("Unknown time");
  expect(logged).toHaveBeenCalled();
});
```

Run: `npx vitest run src/lib/relativeTime.test.ts`
Expected: FAIL, "Failed to resolve import ./relativeTime".

Create `frontend/src/lib/relativeTime.ts`:

```ts
const relative = new Intl.RelativeTimeFormat("en-MY", { numeric: "auto" });

// Each unit and how many of it make the next one up.
const STEPS: ReadonlyArray<[Intl.RelativeTimeFormatUnit, number]> = [
  ["second", 60],
  ["minute", 60],
  ["hour", 24],
  ["day", 7],
  ["week", 4.345],
  ["month", 12],
];

/** "2 minutes ago", "yesterday". Only the notification list uses relative time (SCREENS.md 1.3.3). */
export const formatRelative = (iso: string, now: Date): string => {
  const then = Date.parse(iso);
  if (Number.isNaN(then)) {
    console.error("formatRelative: not an ISO 8601 value", iso);
    return "Unknown time";
  }
  let value = (then - now.getTime()) / 1000;
  for (const [unit, size] of STEPS) {
    // `|| 0` turns -0 into 0, so "just now" reads "now" and not "0 seconds ago".
    if (Math.abs(value) < size) return relative.format(Math.round(value) || 0, unit);
    value /= size;
  }
  return relative.format(Math.round(value) || 0, "year");
};
```

Run: `npx vitest run src/lib/relativeTime.test.ts`
Expected: PASS, 6 tests.

- [ ] **Step 2: Write the failing Notifications tests**

Create `frontend/src/pages/NotificationsPage.test.tsx`:

```tsx
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { expect, test, vi } from "vitest";
import { FIXTURE_IDS } from "../mocks/fixtures";
import { errorBody } from "../mocks/handlers";
import { renderApp } from "../test/renderApp";

test("lists notifications with unread markers and receipt links, and opening marks nothing read", async () => {
  const { requests } = renderApp({ path: "/notifications" });
  const list = await screen.findByRole("list", { name: "Notifications" });
  expect(within(list).getAllByRole("listitem")).toHaveLength(6);
  expect(within(list).getAllByText("Unread.")).toHaveLength(2);
  expect(within(list).getAllByRole("link")[0]?.getAttribute("href")).toMatch(/^\/activity\/[0-9a-f-]{36}$/);
  expect(requests.some((entry) => entry.startsWith("POST"))).toBe(false);
});

test("Mark all as read calls N3 with the newest ID shown and clears the unread markers and the bell", async () => {
  renderApp({ path: "/notifications" });
  await screen.findByRole("link", { name: "Notifications, 2 unread" });
  const list = await screen.findByRole("list", { name: "Notifications" });
  fireEvent.click(screen.getByRole("button", { name: "Mark all as read" }));
  expect(await screen.findByText("Notifications marked as read")).toBeInTheDocument();
  await waitFor(() => expect(within(list).queryAllByText("Unread.")).toHaveLength(0));
  await waitFor(() => expect(screen.queryByRole("link", { name: /unread/ })).not.toBeInTheDocument());
});

test("an account with no notifications says so", async () => {
  renderApp({ path: "/notifications", activeAccountId: FIXTURE_IDS.hana });
  expect(await screen.findByText("No notifications yet.")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Mark all as read" })).toBeDisabled();
});

test("a failed N3 says so and leaves the list as it was", async () => {
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
  renderApp({ path: "/notifications", overrides: [http.post("*/api/notifications/read", () => HttpResponse.json(errorBody("DB_UNAVAILABLE", "down"), { status: 503 }))] });
  const list = await screen.findByRole("list", { name: "Notifications" });
  fireEvent.click(screen.getByRole("button", { name: "Mark all as read" }));
  expect(await screen.findByText("Can't mark notifications as read")).toBeInTheDocument();
  expect(within(list).getAllByText("Unread.")).toHaveLength(2);
});

test("during a run nothing but L1 is requested and Mark all as read is disabled", async () => {
  const { requests } = renderApp({ path: "/notifications", scenario: "run-active" });
  expect(await screen.findByText(/An experiment run is in progress/)).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Mark all as read" })).toBeDisabled();
  expect(requests.every((entry) => entry === "GET /api/loadgen/status")).toBe(true);
});
```

Run: `npx vitest run src/pages/NotificationsPage.test.tsx`
Expected: FAIL. `/notifications` renders "Page not found."

- [ ] **Step 3: Add N2 and write the page**

Add to `queryKeys` in `frontend/src/app/queries.ts`:

```ts
  notifications: (accountId: string, cursor: string | null) => ["notifications", accountId, "page", cursor] as const,
```

and append:

```ts
/** N2: one page of notifications for the account, newest first. */
export const readNotifications = (api: ApiClient, accountId: string, cursor: string | null) => {
  const query = { account_id: accountId, limit: 20, ...(cursor ? { cursor } : {}) };
  return runRead({ method: "GET", path: `/api/notifications?${new URLSearchParams({ ...query, limit: "20" }).toString()}` }, () =>
    api.GET("/api/notifications", { params: { query } }),
  );
};
```

Create `frontend/src/pages/NotificationsPage.tsx`:

```tsx
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Link } from "react-router";
import { useRequiredAccount } from "../app/activeAccount";
import { useApi } from "../app/ApiContext";
import { queryKeys, readNotifications } from "../app/queries";
import type { ReceiptLinkState } from "../app/receiptState";
import { useFreezeReason, useRunStatus } from "../app/runStatus";
import { useWalletQuery } from "../app/useWalletQuery";
import { Button } from "../components/actions/Button";
import { AmountText } from "../components/data/AmountText";
import { EmptyState } from "../components/feedback/EmptyState";
import { InlineAlert } from "../components/feedback/InlineAlert";
import { Skeleton } from "../components/feedback/Skeleton";
import { useToast } from "../components/feedback/Toast";
import { PageHeader } from "../components/layout/PageHeader";
import { Pagination } from "../components/layout/Pagination";
import { runRead } from "../lib/reads";
import { formatRelative } from "../lib/relativeTime";

const RECEIPT_STATE: ReceiptLinkState = { knownSent: true };
const utc = new Intl.DateTimeFormat("en-MY", { dateStyle: "medium", timeStyle: "medium", timeZone: "UTC" });

/** UTC tooltip (SCREENS.md 1.3.2). format() throws on an invalid date, so check first. */
const utcTitle = (iso: string): string | undefined => {
  const time = Date.parse(iso);
  return Number.isNaN(time) ? undefined : `${utc.format(new Date(time))} UTC`;
};

/** SCREENS.md 4.6: transfer notices for the active account. Opening the page marks nothing read. */
export const NotificationsPage = () => {
  const api = useApi();
  const queryClient = useQueryClient();
  const toast = useToast();
  const { accountId } = useRequiredAccount();
  const freezeReason = useFreezeReason();
  const { running } = useRunStatus();
  const [cursors, setCursors] = useState<Array<string | null>>([null]);
  const cursor = cursors[cursors.length - 1] ?? null;
  const page = useWalletQuery({ queryKey: queryKeys.notifications(accountId, cursor), queryFn: () => readNotifications(api, accountId, cursor) });
  const items = page.data?.items ?? [];
  const newest = items[0];
  const next = page.data?.next_cursor ?? null;

  // N3 with the newest notification ID shown (SCREENS.md 4.6).
  const markRead = useMutation({
    mutationFn: (upToId: string) =>
      runRead({ method: "POST", path: "/api/notifications/read" }, () => api.POST("/api/notifications/read", { body: { account_id: accountId, up_to_id: upToId } })),
    onSuccess: () => {
      toast.show("Notifications marked as read");
      void queryClient.invalidateQueries({ queryKey: ["notifications", accountId] });
    },
    onError: (error) => console.warn("Mark all as read failed", error),
  });

  const hasUnread = items.some((item) => !item.read);
  const reason = freezeReason ?? (page.data && !hasUnread ? "No unread notifications." : undefined);
  const now = new Date();

  return (
    <div className="mx-auto flex max-w-form flex-col gap-md">
      <PageHeader
        title="Notifications"
        action={
          <Button
            variant="secondary"
            loading={markRead.isPending}
            disabled={!newest || !hasUnread || freezeReason !== null}
            disabledReason={reason}
            onClick={() => {
              if (newest) markRead.mutate(newest.id);
            }}
          >
            Mark all as read
          </Button>
        }
      />
      {markRead.isError ? (
        <InlineAlert variant="danger" title="Can't mark notifications as read" announce>
          The service didn't answer. Try again in a moment.
        </InlineAlert>
      ) : null}
      {running ? <p className="text-body-sm text-fg-muted">Paused during experiment run</p> : null}
      {page.data && items.length === 0 ? (
        <EmptyState message="No notifications yet." />
      ) : page.data ? (
        <ul aria-label="Notifications" className="flex flex-col divide-y divide-border rounded-lg border border-border bg-surface">
          {items.map((item) => (
            <li key={item.id}>
              <Link to={`/activity/${item.transaction_id}`} state={RECEIPT_STATE} className="flex items-start gap-sm p-md transition-colors duration-150 hover:bg-muted">
                <span className="mt-2 flex size-2 shrink-0">{item.read ? null : <span aria-hidden className="size-2 rounded-full bg-accent" />}</span>
                <span className="flex min-w-0 flex-1 flex-col gap-xs">
                  <span className="text-body-md text-fg">
                    {item.read ? null : <span className="sr-only">Unread. </span>}
                    {item.message}
                  </span>
                  <time dateTime={item.created_at} title={utcTitle(item.created_at)} className="text-body-sm text-fg-muted">
                    {formatRelative(item.created_at, now)}
                  </time>
                </span>
                <AmountText amount={item.amount} direction="in" />
              </Link>
            </li>
          ))}
        </ul>
      ) : page.isError ? (
        <InlineAlert variant="warning" title="Can't load notifications">
          The service didn't answer. Try again in a moment.
        </InlineAlert>
      ) : (
        <Skeleton className="h-control-md w-full" />
      )}
      <Pagination
        hasPrevious={cursors.length > 1}
        hasNext={next !== null}
        onPrevious={() => setCursors((stack) => stack.slice(0, -1))}
        onNext={() => {
          if (next !== null) setCursors((stack) => [...stack, next]);
        }}
      />
    </div>
  );
};
```

In `frontend/src/routes.tsx`, import `NotificationsPage` and add after the receipt route:

```tsx
          { path: "notifications", element: <RequireAccount><NotificationsPage /></RequireAccount> },
```

- [ ] **Step 4: Run the tests**

Run: `npx vitest run src/pages/NotificationsPage.test.tsx src/lib/relativeTime.test.ts`
Expected: PASS: 5 page tests, 6 relative time tests.

- [ ] **Step 5: Run the suite, typecheck and commit**

Run: `npm test && npm run typecheck`
Expected: all pass.

```bash
git add src/lib/relativeTime.ts src/lib/relativeTime.test.ts src/app/queries.ts src/pages/NotificationsPage.tsx src/pages/NotificationsPage.test.tsx src/routes.tsx
git commit -m "phase-c/8f: add the Notifications route

Co-Authored-By: Claude <claude@anthropic.com>"
```

---

### Task 8g: `/accounts/new` Open account (brief step 8, SCREENS.md 4.7)

**Files:**
- Modify: `frontend/src/pages/OpenAccountPage.tsx` (the form, on top of the Task 4 note)
- Test: `frontend/src/pages/OpenAccountPage.test.tsx`
- Notes: CC-048 in `docs/dev-notes/checkpoint-c.md`

**Interfaces:**
- Consumes: `runRequest` with `expectedId` (Task 7); `useActiveAccount` (Task 4); `useFreezeReason` (Task 5); `isNeedsAccountState` (Task 4); `DebugDetails` (Task 3); `queryKeys.accounts` (Task 4); Phase B `Field`, `TextInput`, `Select`, `Button`, `InlineAlert`, `IdText`, `PageHeader`.
- Produces: the full `OpenAccountPage` (the route already exists from Task 4).

- [ ] **Step 1: Log the A1 retry rule**

Append to `docs/dev-notes/checkpoint-c.md`:

```markdown
### CC-048 · Decision · Phase C · 2026-09-26
- **What:** Open account sends A1 with a client-generated `id` (G4). The ID is kept while the owner name stays the same, so pressing "Open account" again after "Status unknown" repeats the same request, and the idempotency rule stops a second account. A changed name gets a new ID. A success needs the returned `id` to match (CC-045). The unknown state reads "Status unknown" with "Check the account list before opening another." (SCREENS.md 4.7), plus the account ID.
- **Why:** SCREENS.md 4.7 and G4 add the client ID but do not say when a new one is made.
- **Alternatives:** A new ID on every press (rejected: a timeout followed by a second press could open two accounts, which is exactly what G4 prevents).
- **Affects:** `frontend/src/pages/OpenAccountPage.tsx`
- **Needs review:** No
```

- [ ] **Step 2: Write the failing tests**

Create `frontend/src/pages/OpenAccountPage.test.tsx`:

```tsx
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { http } from "msw";
import { expect, test } from "vitest";
import { ACTIVE_ACCOUNT_KEY } from "../app/activeAccount";
import { createMockDb } from "../mocks/db";
import { renderApp } from "../test/renderApp";

const recordAccountIds = (ids: string[]) =>
  http.post("*/api/accounts", async ({ request }) => {
    const body: unknown = await request.clone().json();
    if (typeof body === "object" && body !== null && "id" in body) ids.push(String(body.id));
    return undefined;
  });

const open = async (name: string) => {
  fireEvent.change(await screen.findByLabelText("Owner name"), { target: { value: name } });
  fireEvent.click(screen.getByRole("button", { name: "Open account" }));
};

test("the form has the owner name and a disabled MYR currency select", async () => {
  renderApp({ path: "/accounts/new" });
  expect(await screen.findByLabelText("Owner name")).toHaveAttribute("maxLength", "80");
  const currency = screen.getByLabelText("Currency");
  expect(currency).toBeDisabled();
  expect(currency).toHaveValue("MYR");
  expect(screen.getByText("Other currencies aren't available yet.")).toBeInTheDocument();
});

test("an empty name is caught before any request", async () => {
  const { requests } = renderApp({ path: "/accounts/new" });
  await screen.findByRole("button", { name: "Open account" });
  await waitFor(() => expect(screen.getByRole("button", { name: "Open account" })).toBeEnabled());
  await open("   ");
  expect(await screen.findByText("Enter the owner's name.")).toBeInTheDocument();
  expect(requests.some((entry) => entry.startsWith("POST"))).toBe(false);
});

test("success shows the new ID; Use this account makes it active and goes home", async () => {
  const db = createMockDb();
  const { router } = renderApp({ path: "/accounts/new", db, activeAccountId: null });
  await waitFor(() => expect(screen.getByRole("button", { name: "Open account" })).toBeEnabled());
  await open("Farah Aziz");
  expect(await screen.findByText("Account opened")).toBeInTheDocument();
  // The shell's Find by ID popover has a "Use this account" button too: use the one in the alert.
  fireEvent.click(within(screen.getByRole("alert")).getByRole("button", { name: "Use this account" }));
  await waitFor(() => expect(router.state.location.pathname).toBe("/"));
  const id = window.localStorage.getItem(ACTIVE_ACCOUNT_KEY) ?? "";
  expect(db.getAccount(id, "primary")?.owner_name).toBe("Farah Aziz");
});

test("Top up makes the new account active and goes to /topup", async () => {
  const { router } = renderApp({ path: "/accounts/new" });
  await waitFor(() => expect(screen.getByRole("button", { name: "Open account" })).toBeEnabled());
  await open("Farah Aziz");
  fireEvent.click(await screen.findByRole("button", { name: "Top up" }));
  await waitFor(() => expect(router.state.location.pathname).toBe("/topup"));
});

test("a timeout shows Status unknown, and pressing again reuses the same ID so only one account opens", async () => {
  const ids: string[] = [];
  const db = createMockDb();
  const { setScenario } = renderApp({ path: "/accounts/new", db, overrides: [recordAccountIds(ids)] });
  await waitFor(() => expect(screen.getByRole("button", { name: "Open account" })).toBeEnabled());
  setScenario("timeout");
  await open("Farah Aziz");
  expect(await screen.findByText("Status unknown")).toBeInTheDocument();
  expect(screen.getByText("Check the account list before opening another.")).toBeInTheDocument();
  setScenario("normal");
  fireEvent.click(screen.getByRole("button", { name: "Open account" }));
  expect(await screen.findByText("Account opened")).toBeInTheDocument();
  expect(ids).toHaveLength(2);
  expect(ids[1]).toBe(ids[0]);
});

test("db-unavailable: Account not opened", async () => {
  renderApp({ path: "/accounts/new", scenario: "db-unavailable" });
  await waitFor(() => expect(screen.getByRole("button", { name: "Open account" })).toBeEnabled());
  await open("Farah Aziz");
  expect(await screen.findByText("Account not opened")).toBeInTheDocument();
});

test("during a run Open account is disabled with the reason", async () => {
  renderApp({ path: "/accounts/new", scenario: "run-active" });
  expect(await screen.findByText(/An experiment run is in progress/)).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Open account" })).toBeDisabled();
});
```

Run: `npx vitest run src/pages/OpenAccountPage.test.tsx`
Expected: FAIL. There is no "Owner name" field yet.

- [ ] **Step 3: Write the form**

Replace `frontend/src/pages/OpenAccountPage.tsx` with:

```tsx
import { useQueryClient } from "@tanstack/react-query";
import { useRef, useState, type FormEvent } from "react";
import { useLocation, useNavigate } from "react-router";
import type { components } from "../api/schema";
import { useActiveAccount } from "../app/activeAccount";
import { useApi } from "../app/ApiContext";
import { queryKeys } from "../app/queries";
import { isNeedsAccountState } from "../app/RequireAccount";
import { useFreezeReason } from "../app/runStatus";
import { Button } from "../components/actions/Button";
import { IdText } from "../components/data/IdText";
import { DebugDetails } from "../components/failover/DebugDetails";
import { InlineAlert } from "../components/feedback/InlineAlert";
import { Field } from "../components/forms/Field";
import { Select } from "../components/forms/Select";
import { TextInput } from "../components/forms/TextInput";
import { PageHeader } from "../components/layout/PageHeader";
import { runRequest, type RequestDebug } from "../lib/api";

type Account = components["schemas"]["Account"];
type Result =
  | { state: "opened"; account: Account }
  | { state: "failed"; message: string; id: string; debug: RequestDebug }
  | { state: "unknown"; id: string; debug: RequestDebug };

/** SCREENS.md 4.7: create an account to use in the wallet. */
export const OpenAccountPage = () => {
  const api = useApi();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const location = useLocation();
  const { setAccountId } = useActiveAccount();
  const freezeReason = useFreezeReason();
  const [name, setName] = useState("");
  const [nameError, setNameError] = useState<string | undefined>();
  const [result, setResult] = useState<Result | null>(null);
  const [submitting, setSubmitting] = useState(false);
  // G4: the same name keeps the same ID, so a repeat after "Status unknown" is safe (CC-048).
  const attempt = useRef<{ id: string; name: string } | null>(null);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (freezeReason !== null || submitting) return;
    const ownerName = name.trim();
    if (ownerName === "") return setNameError("Enter the owner's name.");
    if (ownerName.length > 80) return setNameError("Use 80 characters or fewer.");
    setNameError(undefined);
    if (attempt.current?.name !== ownerName) attempt.current = { id: crypto.randomUUID(), name: ownerName };
    const { id } = attempt.current;
    setSubmitting(true);
    try {
      const { outcome, data, debug } = await runRequest({ method: "POST", path: "/api/accounts", transactionId: id, expectedId: id }, () =>
        api.POST("/api/accounts", { body: { id, owner_name: ownerName, currency: "MYR" } }),
      );
      if (outcome.state === "sent" && data) {
        attempt.current = null;
        setResult({ state: "opened", account: data });
        void queryClient.invalidateQueries({ queryKey: queryKeys.accounts() });
      } else if (outcome.state === "rejected") {
        setResult(null);
        setNameError("The service didn't accept this name. Use 1 to 80 characters.");
      } else if (outcome.state === "failed") {
        if (outcome.code === "IDEMPOTENCY_CONFLICT") attempt.current = null;
        const message =
          outcome.code === "IDEMPOTENCY_CONFLICT" ? "This account ID was already used. Open the account again." : "The service is unavailable. Try again in a moment.";
        setResult({ state: "failed", message, id, debug });
      } else {
        setResult({ state: "unknown", id, debug });
      }
    } catch (error) {
      // runRequest never throws; anything here is a bug, and the account may exist.
      console.error("Open account failed unexpectedly", error);
      setResult({ state: "unknown", id, debug: { method: "POST", path: "/api/accounts", status: null, kind: "network", code: null, requestId: null, transactionId: id, elapsedMs: 0, startedAtUtc: new Date().toISOString() } });
    } finally {
      setSubmitting(false);
    }
  };

  const use = (accountId: string, to: string) => {
    setAccountId(accountId);
    void navigate(to);
  };

  return (
    <div className="mx-auto flex max-w-form flex-col gap-md">
      <PageHeader title="Open account" />
      {isNeedsAccountState(location.state) && result?.state !== "opened" ? <InlineAlert variant="info" title="Pick an account or open a new one." /> : null}
      {result?.state === "opened" ? (
        <InlineAlert
          variant="success"
          title="Account opened"
          announce
          actions={
            <>
              <Button onClick={() => use(result.account.id, "/")}>Use this account</Button>
              <Button variant="secondary" onClick={() => use(result.account.id, "/topup")}>
                Top up
              </Button>
            </>
          }
        >
          <p className="flex flex-wrap items-center gap-xs">
            {result.account.owner_name} <IdText id={result.account.id} name="Account ID" />
          </p>
        </InlineAlert>
      ) : (
        <form onSubmit={(event) => void submit(event)} noValidate className="flex flex-col gap-md">
          <Field label="Owner name" error={nameError}>
            {(control) => <TextInput {...control} value={name} maxLength={80} autoComplete="name" onChange={(event) => setName(event.target.value)} />}
          </Field>
          <Field label="Currency" helper="Other currencies aren't available yet.">
            {(control) => (
              <Select {...control} value="MYR" disabled onChange={() => undefined}>
                <option value="MYR">MYR</option>
              </Select>
            )}
          </Field>
          <div>
            <Button type="submit" loading={submitting} disabled={freezeReason !== null} disabledReason={freezeReason ?? undefined}>
              Open account
            </Button>
          </div>
        </form>
      )}
      {result?.state === "unknown" ? (
        <div className="flex flex-col gap-sm">
          <InlineAlert variant="warning" title="Status unknown" announce>
            <p>Check the account list before opening another.</p>
            <p className="mt-xs flex flex-wrap items-center gap-xs text-body-sm text-fg-muted">
              Account ID <IdText id={result.id} name="Account ID" />
            </p>
          </InlineAlert>
          <DebugDetails debug={result.debug} />
        </div>
      ) : null}
      {result?.state === "failed" ? (
        <div className="flex flex-col gap-sm">
          <InlineAlert variant="danger" title="Account not opened" announce>
            {result.message}
          </InlineAlert>
          <DebugDetails debug={result.debug} />
        </div>
      ) : null}
    </div>
  );
};
```

The currency select is the one place the UI shows "MYR" (DESIGN.md 9.4).

- [ ] **Step 4: Run the tests**

Run: `npx vitest run src/pages/OpenAccountPage.test.tsx src/app/shell.test.tsx`
Expected: PASS: 7 open-account tests and the shell tests, which still find the "Pick an account or open a new one." note.

- [ ] **Step 5: Run the suite, typecheck and commit**

Run: `npm test && npm run typecheck`
Expected: all pass.

```bash
git add ../docs/dev-notes/checkpoint-c.md src/pages/OpenAccountPage.tsx src/pages/OpenAccountPage.test.tsx
git commit -m "phase-c/8g: add the Open account form with a reusable client ID

Co-Authored-By: Claude <claude@anthropic.com>"
```

---

### Task 8h: `/status` System status (brief step 8, SCREENS.md 4.8)

**Files:**
- Create: `frontend/src/pages/StatusPage.tsx`
- Modify: `frontend/src/app/queries.ts` (S1), `frontend/src/routes.tsx`
- Test: `frontend/src/pages/StatusPage.test.tsx`

**Interfaces:**
- Consumes: `useRunStatus` (Task 5); `useIntervals`, `useWalletQuery`, `useApi` (Task 4); Phase B `ServiceHealthPanel`, `ServiceHealthRow`, `Card`, `Timestamp`, `IdText`, `PageHeader`.
- Produces: `queryKeys.serviceStatus(service)` and `readServiceStatus(api, service)` (S1); `StatusPage`, routed at `/status` without `RequireAccount` (it does not depend on an account).

- [ ] **Step 1: Write the failing tests**

Create `frontend/src/pages/StatusPage.test.tsx`:

```tsx
import { screen, waitFor, within } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { expect, test } from "vitest";
import { errorBody } from "../mocks/handlers";
import { renderApp } from "../test/renderApp";
import { resetRequestLog } from "../test/server";

const S1 = (entry: string) => entry.startsWith("GET /api/status/");
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

test("one row per service with reachability and database role, and the Load Generator row", async () => {
  renderApp({ path: "/status" });
  expect(screen.getByRole("heading", { level: 1, name: "System status" })).toBeInTheDocument();
  const table = await screen.findByRole("table", { name: "Service health" });
  await within(table).findByText("Replica");
  for (const name of ["Account", "Transaction", "Query", "Notification"]) expect(within(table).getByText(name)).toBeInTheDocument();
  expect(within(table).getAllByText("Primary")).toHaveLength(3);
  // The column header also reads "Reachable", so count cells only.
  expect(within(table).getAllByRole("cell", { name: "Reachable" })).toHaveLength(4);
  const loadgen = screen.getByRole("region", { name: "Load Generator" });
  expect(within(loadgen).getByText("Idle")).toBeInTheDocument();
  expect(screen.getByText("Checks pause during experiment runs. Use Grafana to watch a run.")).toBeInTheDocument();
});

test("a service that does not answer is unreachable with an unknown role", async () => {
  renderApp({ path: "/status", overrides: [http.get("*/api/status/query", () => HttpResponse.error())] });
  const table = await screen.findByRole("table", { name: "Service health" });
  await within(table).findByText("Unreachable");
  expect(within(table).getByText("Unknown")).toBeInTheDocument();
});

test("S1 polls on its interval and stops when the route is left", async () => {
  const { requests, router } = renderApp({ path: "/status", intervals: { statusMs: 50 } });
  await waitFor(() => expect(requests.filter(S1).length).toBeGreaterThanOrEqual(8));
  await router.navigate("/nowhere");
  resetRequestLog();
  await sleep(200);
  expect(requests.filter(S1)).toEqual([]);
});

test("during a run the Load Generator shows Running with the run ID, and S1 is not requested", async () => {
  const { requests } = renderApp({ path: "/status", scenario: "run-active", intervals: { statusMs: 50 } });
  const loadgen = await screen.findByRole("region", { name: "Load Generator" });
  expect(await within(loadgen).findByText("Running")).toBeInTheDocument();
  expect(within(loadgen).getByText("run-mock-001")).toBeInTheDocument();
  await sleep(200);
  expect(requests.filter(S1)).toEqual([]);
});

test("a Load Generator that cannot answer shows Unreachable", async () => {
  renderApp({ path: "/status", overrides: [http.get("*/api/loadgen/status", () => HttpResponse.json(errorBody("INTERNAL_ERROR", "x"), { status: 500 }))] });
  const loadgen = await screen.findByRole("region", { name: "Load Generator" });
  expect(await within(loadgen).findByText("Unreachable")).toBeInTheDocument();
});
```

Run: `npx vitest run src/pages/StatusPage.test.tsx`
Expected: FAIL. `/status` renders "Page not found."

- [ ] **Step 2: Add S1 and write the page**

Add to `queryKeys` in `frontend/src/app/queries.ts`:

```ts
  serviceStatus: (service: ServiceName) => ["status", service] as const,
```

and append (with `export type ServiceName = components["schemas"]["ServiceName"];` next to the `Account` type):

```ts
/** S1: health and the database role one service sees (G7, G9). */
export const readServiceStatus = (api: ApiClient, service: ServiceName) =>
  runRead({ method: "GET", path: `/api/status/${service}` }, () => api.GET("/api/status/{service}", { params: { path: { service } } }));
```

Create `frontend/src/pages/StatusPage.tsx`:

```tsx
import type { UseQueryResult } from "@tanstack/react-query";
import { CircleX } from "lucide-react";
import { useId, type ReactNode } from "react";
import type { components } from "../api/schema";
import { useApi } from "../app/ApiContext";
import { useIntervals } from "../app/AppConfig";
import { queryKeys, readServiceStatus, type ServiceName } from "../app/queries";
import { useRunStatus } from "../app/runStatus";
import { useWalletQuery } from "../app/useWalletQuery";
import { Card } from "../components/data/Card";
import { Timestamp } from "../components/data/Timestamp";
import { ServiceHealthPanel, type ServiceHealthRow } from "../components/feedback/ServiceHealthPanel";
import { PageHeader } from "../components/layout/PageHeader";

type ServiceStatus = components["schemas"]["ServiceStatus"];

const LABELS: Record<ServiceName, string> = { account: "Account", transaction: "Transaction", query: "Query", notification: "Notification" };

/** S1 every 5s while this route is open. useWalletQuery pauses it during a run; the interval stops when hidden or left (SCREENS.md 1.5). */
const useServiceStatus = (service: ServiceName) => {
  const api = useApi();
  const { statusMs } = useIntervals();
  return useWalletQuery({ queryKey: queryKeys.serviceStatus(service), queryFn: () => readServiceStatus(api, service), refetchInterval: statusMs });
};

/** A service that did not answer is unreachable, and its role cannot be known. */
const toRow = (service: ServiceName, query: UseQueryResult<ServiceStatus, Error>): ServiceHealthRow => ({
  name: LABELS[service],
  reachable: query.isError ? false : query.data ? query.data.db_reachable : null,
  dbRole: query.isError ? "unknown" : (query.data?.db_role ?? "unknown"),
  latencyMs: query.isError ? null : (query.data?.latency_ms ?? null),
  checkedAt: query.data?.checked_at ?? null,
});

/** Idle, Running (with run ID and end time) or Unreachable (SCREENS.md 4.8). */
const LoadGeneratorCard = () => {
  const run = useRunStatus();
  const headingId = useId();
  let value: ReactNode;
  if (!run.known) value = <p className="text-body-md text-fg-muted">Checking</p>;
  else if (run.reachable === false)
    value = (
      <p className="inline-flex items-center gap-xs text-body-md text-danger-fg">
        <CircleX aria-hidden className="size-4" />
        Unreachable
      </p>
    );
  else if (run.running)
    value = (
      <div className="flex flex-col gap-xs text-body-md text-fg">
        <p className="text-label-lg">Running</p>
        <p className="flex flex-wrap items-center gap-xs">
          Run <span className="font-mono text-mono-sm">{run.runId ?? "unknown"}</span>
        </p>
        {run.endsAt ? (
          <p>
            Ends <Timestamp iso={run.endsAt} />
          </p>
        ) : null}
      </div>
    );
  else value = <p className="text-body-md text-fg">Idle</p>;
  return (
    <Card aria-labelledby={headingId} className="flex flex-col gap-sm">
      <h2 id={headingId} className="text-label-lg text-fg">
        Load Generator
      </h2>
      {value}
    </Card>
  );
};

/** SCREENS.md 4.8: service health and the database role each service sees. */
export const StatusPage = () => {
  const { running } = useRunStatus();
  const account = useServiceStatus("account");
  const transaction = useServiceStatus("transaction");
  const query = useServiceStatus("query");
  const notification = useServiceStatus("notification");
  const all = [account, transaction, query, notification];
  const rows = [toRow("account", account), toRow("transaction", transaction), toRow("query", query), toRow("notification", notification)];
  const nothingYet = all.every((item) => item.data === undefined && !item.isError);

  return (
    <div className="mx-auto flex max-w-table flex-col gap-lg">
      <PageHeader title="System status" description="Checks pause during experiment runs. Use Grafana to watch a run." />
      {running ? <p className="text-body-sm text-fg-muted">Paused during experiment run</p> : null}
      <ServiceHealthPanel rows={rows} state={nothingYet ? "loading" : "ready"} />
      <LoadGeneratorCard />
    </div>
  );
};
```

In `frontend/src/routes.tsx`, import `StatusPage` and add before the `*` route (no `RequireAccount`):

```tsx
          { path: "status", element: <StatusPage /> },
```

- [ ] **Step 3: Run the tests**

Run: `npx vitest run src/pages/StatusPage.test.tsx`
Expected: PASS, 5 tests. During a run, S1 shows nothing new, but the table keeps any rows it already had, marked by the paused line.

- [ ] **Step 4: Run the suite, typecheck and commit**

Run: `npm test && npm run typecheck`
Expected: all pass.

```bash
git add src/app/queries.ts src/pages/StatusPage.tsx src/pages/StatusPage.test.tsx src/routes.tsx
git commit -m "phase-c/8h: add the System status route

Co-Authored-By: Claude <claude@anthropic.com>"
```

---

### Task 9: Acceptance tests across routes (brief step 9)

Brief step 9 names three tests. Two already exist and are not rewritten here:
- **Outcome state machine, every transition in SCREENS.md 2.1:** `src/outcome/machine.test.ts` (Task 7).
- **Read-your-writes, an older `updated_at` is ignored:** `src/app/balances.test.tsx` (Task 6), plus the replica-lag tests on `/send` and `/topup` (Tasks 8b and 8c).
- **Read freeze, no request except L1 while running:** `src/app/runStatus.test.tsx` (Task 5) covers the shell. This task adds the same check on every route, a guard that keeps MSW out of app code, and the production bundle checks.

**Files:**
- Create: `frontend/src/test/acceptance.test.tsx`
- Modify: `frontend/src/test/guards.test.ts`

**Interfaces:**
- Consumes: `renderApp`, `requestLog` (Task 4); every route (Tasks 4 and 8a to 8h).
- Produces: nothing new for later tasks.

- [ ] **Step 1: Write the route-wide freeze test and the MSW guard**

Create `frontend/src/test/acceptance.test.tsx`:

```tsx
import { screen } from "@testing-library/react";
import { expect, test } from "vitest";
import { FIXTURE_IDS } from "../mocks/fixtures";
import { upsertAttempt } from "../outcome/sessionAttempts";
import { renderApp } from "./renderApp";

const L1 = "GET /api/loadgen/status";
const SEEDED_ID = "00000000-0000-4000-8000-000000000001";
const ROUTES = ["/", "/send", "/topup", "/activity", `/activity/${SEEDED_ID}`, "/notifications", "/accounts/new", "/status", "/nowhere"];

test.each(ROUTES)("read freeze on %s: while L1 reports running, nothing but L1 is requested (SCREENS.md 1.6)", async (path) => {
  // An unknown attempt puts a Check status button on /activity, the most tempting request of all.
  upsertAttempt(FIXTURE_IDS.aisyah, {
    id: "0f0e0d0c-0b0a-4908-8706-050403020100",
    kind: "transfer",
    amount: "10.00",
    counterpartyName: "Daniel Tan",
    counterpartyId: FIXTURE_IDS.daniel,
    reference: null,
    state: "unknown",
    message: "m",
    at: "2026-09-26T10:00:00.000Z",
  });
  const { requests } = renderApp({ path, scenario: "run-active", intervals: { runStatusMs: 40, unreadMs: 40, statusMs: 40 } });
  expect(await screen.findByText(/An experiment run is in progress/)).toBeInTheDocument();
  await new Promise((resolve) => setTimeout(resolve, 250));
  expect(requests.filter((entry) => entry === L1).length).toBeGreaterThanOrEqual(3);
  expect(requests.filter((entry) => entry !== L1)).toEqual([]);
});
```

Add to `frontend/src/test/guards.test.ts`:

```ts
test("MSW is imported only by the mocks and the tests, so app code cannot depend on it", () => {
  const allowed = (path: string) => path.startsWith("mocks/") || path.startsWith("test/") || /\.test\.tsx?$/.test(path);
  expect(offenders(/from ["']msw/, allowed)).toEqual([]);
});
```

- [ ] **Step 2: Run them**

Run: `npx vitest run src/test`
Expected: PASS: 9 route freeze tests and all guard tests. These tests pin behaviour that Tasks 4 to 8 already built, so they pass on first run. Check that they can fail: temporarily change `enabled: !frozen && (options.enabled ?? true)` in `src/app/useWalletQuery.ts` to `enabled: options.enabled ?? true`, run `npx vitest run src/test/acceptance.test.tsx`, and confirm every route fails. Then restore the line and run again to confirm they pass.

- [ ] **Step 3: Run the Phase B and Phase C acceptance commands**

Run (from `frontend/`):

```bash
npm test
npm run typecheck
npm run build
grep -l "Component review" dist/assets/*.js || echo "dev page not in bundle"
grep -lE "mockServiceWorker|setupWorker" dist/assets/*.js || echo "msw not in bundle"
```

Expected: all tests pass, typecheck is clean, and the build succeeds. The two greps print `dev page not in bundle` and `msw not in bundle`. The guard tests cover the Phase B searches (raw hex, `dark:`, `type="number"`, `parseFloat(` and `Number(`). Unary `+` on money has no automated check (a Checkpoint B deferred minor), so search by hand:

```bash
grep -rnE "[=(,:]\s*\+[a-zA-Z_]" src --include=*.ts --include=*.tsx | grep -v "\.test\." || echo "no unary plus"
```

Expected: `no unary plus`, or only lines where `+` is not applied to money. Record the result in the checkpoint report.

- [ ] **Step 4: Commit**

```bash
git add src/test/acceptance.test.tsx src/test/guards.test.ts
git commit -m "phase-c/9: add route-wide read-freeze and MSW import guard tests

Co-Authored-By: Claude <claude@anthropic.com>"
```

---

### Task 10: Checkpoint C walkthrough and report (brief 8.2)

This task has no new code. It produces the evidence and the report the brief asks for, then stops. Under superpowers:executing-plans, the final whole-branch review and its fix pass run before this task's report is written. Include their outcome in the report.

**Files:**
- Modify: `docs/dev-notes/checkpoint-c.md` (Checkpoint C report), `docs/dev-notes/IMPLEMENTATION_NOTES.md` (Current state, Entries table)

- [ ] **Step 1: Start the mock app**

Run `npm run dev:mock` in the background (from `frontend/`). Open `http://localhost:5173/` with the Playwright browser tools. Expected: the shell with the developer toolbar at the bottom. The console shows MSW's "Mocking enabled" message. If the page shows no data and the console has no MSW message, the `mock` mode `define` did not reach the client. Stop and ledger a ruling (the fallback is `VITE_API_MOCK=true npm run dev` in the shell).

- [ ] **Step 2: Walk every scenario on `/send` and `/topup`**

For each scenario, choose it in the toolbar, then send RM 250.00 to Daniel Tan on `/send` and top up RM 500.00 on `/topup`. Switch to `normal` and reload between scenarios, so the mock database starts fresh (it lives in page memory). Record what each showed in this table, which goes into the report:

| Scenario | Expected on `/send` (brief 8.2) | Seen on `/send` | Seen on `/topup` |
|---|---|---|---|
| `normal` | Transfer sent, new balance, receipt link | | |
| `slow` | Loading state for about 4s, then sent | | |
| `timeout` | Status unknown, "Check status" | | |
| `db-unavailable` | Transfer failed, "No money moved" | | |
| `upstream-unavailable` | Transfer failed, account check message | | Top-up added: T2 never calls the Account Service (CC-026, CC-042) |
| `network-error` | Status unknown, "Check status" | | |
| `replica-lag` | Balance keeps the value from the transfer response | | |
| `run-active` | Run-lock banner, Send disabled, no requests except L1 | | |

For `timeout` and `network-error`, also press "Check status" after switching back to `normal`. It should say "Not sent" and offer "Send again". For `run-active`, list the network requests with `browser_network_requests` and confirm only `/api/loadgen/status` appears after the banner shows. Also try "Download CSV" on `/activity` under `normal` and note whether the mock worker serves the file. A plain download link may bypass the worker. If it does, log a Known issue entry: the real stack serves Q6 through the `/api` proxy.

- [ ] **Step 3: Keyboard-only pass through `/send`**

Without the mouse: Tab from the address bar through the header to the form. Pick a recent recipient chip with Enter, type an amount, Tab to Review and press Enter. In the dialog, check that focus is inside it, that Tab stays inside, and that Escape closes it and returns focus to Review. Reopen it and press Enter on "Send RM 250.00". Check that focus is visible on every control (DESIGN.md 12.1, 12.2, 12.7). Record anything that fails.

- [ ] **Step 4: Both themes on every route**

For each route (`/`, `/send`, `/topup`, `/activity`, a receipt, `/notifications`, `/accounts/new`, `/status`, a not-found path), take a screenshot in Light and in Dark using the theme toggle. The screenshots stay in `.playwright-mcp/` (untracked; do not commit them). Check for text that is hard to read, lime on large surfaces, and missing focus rings. Record anything that fails.

- [ ] **Step 5: Stop the dev server, then write the report**

Append to `docs/dev-notes/checkpoint-c.md`, using the brief 9.4 format, with the real date and results:

```markdown
## Checkpoint C report · <date>
1. **Built:** <the nine routes, MSW with eight scenarios, shell, run lock and read freeze, read-your-writes, the shared outcome model with session attempts; test count>
2. **Acceptance:**
   - Build, typecheck, tests: <commands and results>
   - Phase B searches: <guard tests, the unary plus search result>
   - Bundle: <dev page and MSW absent>
   - Scenario walkthrough: <the table from Step 2, filled in>
   - Keyboard-only pass through /send: <result>
   - Both themes on every route: <result>
   - Final review: <reviewer findings, fixes made test-first, deferred minors>
3. **Needs review:** CC-045 (deviation candidate: sent requires a matching id). <any others>
4. **Open questions:** <anything blocking the next brief, or "None">
5. **Differs from the brief:** <for example 4.9 built with the shell (CC-043), step 8 split (CC-047), scenario scope (CC-042), with IDs>
6. **Next phase needs:** approval of this checkpoint. The next step, the real services and the local Patroni stack, gets its own brief.
```

In `docs/dev-notes/IMPLEMENTATION_NOTES.md`, set Current state to:

```markdown
- Phase: C complete, waiting for approval
- Last checkpoint: C (<date>)
- Waiting on the user: Checkpoint C approval
- Open review items: CC-045<, any others>
```

and change the Phase C row of the Entries table to list the last CC number and "Checkpoint C report".

- [ ] **Step 6: Commit, print the report and stop**

```bash
git add ../docs/dev-notes/checkpoint-c.md ../docs/dev-notes/IMPLEMENTATION_NOTES.md
git commit -m "phase-c/10: checkpoint C report

Co-Authored-By: Claude <claude@anthropic.com>"
```

Print the report in the chat and stop. Do not tag `checkpoint-c` until the user approves.
