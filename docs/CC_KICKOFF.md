# Claude Code kickoff: wallet contract and frontend

Status: agreed 26 September 2026. This file is the brief for building the API contract and the wallet frontend. Read all of it before writing any code.

---

## 0. How to work through this file

1. The work has three phases: A (contract), B (frontend foundation), C (screens). Do them in order.
2. Each phase ends at a checkpoint. At a checkpoint, run the acceptance checks, write the checkpoint report (Section 9.4), print it in the chat, and **stop**. Wait for approval before starting the next phase.
3. If something in this file, `frontend/DESIGN.md` or `frontend/SCREENS.md` conflicts, or a step can't be done as written, ask before choosing. Do not pick quietly.
4. Log every decision you make that these files don't already cover, at the moment you make it (Section 9).

---

## 1. Context

This repository holds the prototype for a final year project on proactive database failover. PostgreSQL runs under Patroni on Kubernetes. A control plane watches health signals and may switch over before a failure. The study compares recovery time against a tuned reactive baseline.

The wallet is the sample application that generates the workload and shows what a user sees during failover. The research does not depend on the UI looking polished. It does depend on the UI and the services behaving honestly under failure. That is why so much of this brief is about timeouts, retries and "unknown" outcomes rather than visuals.

Three facts shape almost every rule below:

1. Recovery time is measured at the application, from the first failed write to the first write the new primary acknowledges. Anything that retries, reconnects or waits silently changes that measurement.
2. Transfers are single database transactions on the primary. Reads for balances and history go to a replica, which can lag.
3. The wallet UI is never used during a measured run. The Load Generator drives those runs.

---

## 2. Inputs

| File | Role | Editable by you |
|---|---|---|
| `frontend/DESIGN.md` | Design system: tokens, components, rules | No. Raise a spec change request |
| `frontend/SCREENS.md` | Screens, shared rules, outcome model, contract changes G1 to G9 | No. Raise a spec change request |
| `docs/CC_KICKOFF.md` | This brief | No |
| `docs/dev-notes/IMPLEMENTATION_NOTES.md` | Your running log | Yes, append only (Section 9) |

---

## 3. Standing rules

Copy this section into the repository's root `CLAUDE.md` (create the file if it doesn't exist) so the rules outlive this session.

1. **Money is a decimal string everywhere.** Never convert money to a JavaScript `number` or a Python `float`. Frontend comparisons use integer sen with `BigInt`.
2. **No automatic retries** on any request, in any layer. TanStack Query runs with `retry: false`. No retry wrappers, no retry middleware.
3. **Fixed timeouts.** UI requests: 5s. Service to service: 2s. Database connect: 2s, `statement_timeout`: 3s.
4. **API types are generated, never written by hand.** Frontend types come from `contract/openapi.json` through `openapi-typescript`.
5. **Styling uses semantic tokens only.** No raw hex outside `frontend/src/styles/tokens.css`. No Tailwind `dark:` variants.
6. **Exact version pins.** No `^` or `~` in `package.json`. Python dependencies pinned with `==`. A new dependency needs a log entry (Section 9) before it is added.
7. **Spec files are read-only for you.** Changes to `DESIGN.md`, `SCREENS.md` or this brief go through a spec change request.
8. **Anything that could touch measurement** (timeouts, retries, connection pooling, the workload, the Load Generator, anything on the write path) is logged as a deviation candidate and flagged in the next checkpoint report.
9. **Prose in docs has no em dashes** and avoids filler. Plain sentences, short paragraphs.
10. **One commit per numbered step**, with a message that names the phase and step, for example `phase-b/4: add tokens.css and Tailwind mapping`.

---

## 4. Repository layout

```
/
├── CLAUDE.md
├── contract/                  Python package: Pydantic models, stub app, openapi.json
│   ├── pyproject.toml
│   ├── README.md
│   ├── wallet_contract/
│   ├── scripts/export_openapi.py
│   ├── tests/
│   └── openapi.json           generated, committed
├── services/                  empty for now; real services come later
├── frontend/
│   ├── DESIGN.md
│   ├── SCREENS.md
│   ├── package.json
│   └── src/
│       ├── api/schema.d.ts    generated, committed
│       └── styles/tokens.css
└── docs/
    ├── CC_KICKOFF.md
    └── dev-notes/IMPLEMENTATION_NOTES.md
```

---

## 5. Pinned versions

Checked on the npm registry and PyPI on 26 September 2026.

### 5.1 Runtimes

| Runtime | Version | Note |
|---|---|---|
| Node.js | 24 LTS, at least 24.15 | `react-router` needs at least 22.22, `jsdom` needs at least 24.15 on the 24 line. Add `.nvmrc` with `24` |
| Python | 3.13 | Supported by FastAPI, Pydantic and Uvicorn. Chosen over 3.14 for wider wheel coverage in the database drivers used later |
| Python tooling | `uv` with `pyproject.toml` | Pin the `uv` version you use in the log |

### 5.2 Frontend

| Package | Version |
|---|---|
| `react`, `react-dom` | 19.3.0 |
| `vite` | 8.3.1 |
| `@vitejs/plugin-react` | 6.1.1 |
| `tailwindcss`, `@tailwindcss/vite` | 4.3.3 |
| `typescript` | **5.9.3** |
| `react-router` | 8.4.0 |
| `@tanstack/react-query` | 5.104.0 |
| `openapi-fetch` | 0.17.0 |
| `openapi-typescript` | 7.13.0 |
| `msw` | 2.15.0 |
| `lucide-react` | 1.48.0 |
| `@fontsource-variable/plus-jakarta-sans` | 5.3.0 |
| `@fontsource-variable/jetbrains-mono` | 5.3.0 |
| `vitest` | 5.0.2 |
| `jsdom` | 30.1.1 |
| `@testing-library/react` | 16.3.3 |
| `@testing-library/dom` | 10.4.2 |
| `@testing-library/jest-dom` | 7.0.1 |
| `@types/react`, `@types/react-dom` | 19.3.0 |
| `@types/node` | latest 24.x |

**TypeScript is held at 5.9.3 on purpose.** The npm `latest` tag is 7.0.2, but `openapi-typescript` 7.13.0 declares a peer dependency of `typescript ^5.x`. Installing 7 gives a peer conflict. Do not upgrade TypeScript without a log entry.

### 5.3 Contract (Python)

| Package | Version |
|---|---|
| `fastapi` | 0.141.1 |
| `pydantic` | 2.13.5 |
| `uvicorn` | 0.54.0 (only if you run the stub locally) |
| `pytest` | latest, pin what you install and log it |

---

## 6. Phase A: contract

**Goal:** Pydantic models for every endpoint, a stub FastAPI app that emits one OpenAPI file for the UI, and tests proving money travels as strings.

### 6.1 Steps

1. Create `contract/` as a `uv` project with Python 3.13. Package name `wallet_contract`.
2. **Money types** (`wallet_contract/money.py`):
   1. `MoneyIn` for request fields: a string matching `^(0|[1-9]\d{0,14})(\.\d{1,2})?$`, validated to `Decimal`. JSON numbers are rejected.
   2. `MoneyOut` for response fields: a `Decimal` serialized as a string with 4 decimal places, matching `NUMERIC(19,4)`.
   3. Both must appear in `openapi.json` as `type: string`, in request and response schemas alike.
3. **Error envelope** (`wallet_contract/errors.py`): `{ "error": { "code", "message", "retryable", "request_id" } }`, with an enum of the codes in `SCREENS.md` Section 2.2.
4. **Models** for every endpoint in `SCREENS.md` Section 1.1, with contract changes G1 to G9 applied. Group them by service: accounts, transactions, query, notifications, loadgen, status.
5. **Internal model** for N1 (`POST /internal/notifications`). It lives in the package but is excluded from the public OpenAPI file.
6. **Idempotency** is documented in the schema descriptions of T1, T2 and A1: a repeated `id` with the same payload returns 200 and the original result, and with a different payload returns 409 `IDEMPOTENCY_CONFLICT`.
7. **Stub app** (`wallet_contract/app.py`): a FastAPI app with a route for every public `/api` endpoint, each returning 501. Every route declares its success response and every error response it can return, using the envelope. `/internal/*`, `/healthz` and `/metrics` are not included.
8. **Export script** (`scripts/export_openapi.py`): writes `contract/openapi.json` with sorted keys, so regenerating an unchanged contract gives an identical file.
9. **`contract/README.md`**: how to regenerate the spec, and the backend decisions in Section 6.2, written as rules for whoever builds the real services.
10. **Tests** (`contract/tests/`):
    1. `MoneyIn` accepts `"250"`, `"250.5"`, `"250.50"` and rejects `250`, `"250.555"`, `"-1"`, `"1e3"`, `""`.
    2. `MoneyOut` serializes `Decimal("250")` as `"250.0000"`.
    3. A schema walk over `openapi.json` finds no money field with `type: number`.
    4. Every write route documents its 422 and 503 responses with the envelope.
    5. The export is deterministic (two runs, identical bytes).

### 6.2 Backend decisions to record in `contract/README.md`

These are settled. The real services will follow them later.

1. A transfer is one database transaction on the primary: deduct, credit and record together. The Account Service call before it is a read-only existence check.
2. Rejected attempts write nothing. Every `transactions` row is a committed money movement. There are no `pending` or `failed` statuses.
3. Transaction and top-up IDs are client-generated UUIDv4 values, idempotent as described in step 6.
4. No automatic retries anywhere on the write path. Timeouts as in Section 3, rule 3.
5. **N1 runs after the response.** The Transaction Service commits, returns 201, and then calls N1 through FastAPI `BackgroundTasks` with a 2s timeout and no retry. A failure is logged and counted in `notifications_dropped_total`. It never changes the transfer result. A notification lost between commit and call is an accepted limitation, stated in the methodology.
6. Query endpoints read from the replica only. T3 reads from the primary.
7. L1 (`/api/loadgen/status`) never touches a database.
8. `/healthz` never touches a database. Connection pool pre-ping is allowed and is stated in the methodology.
9. All timestamps are `TIMESTAMPTZ`. Monthly summaries use `Asia/Kuala_Lumpur` month boundaries.

### 6.3 Checkpoint A

Acceptance:

1. `uv run pytest` passes.
2. `uv run python scripts/export_openapi.py` produces `openapi.json`, and running it twice leaves no git diff.
3. The spec validates as OpenAPI 3.1.
4. The checkpoint report lists every endpoint with its path and response codes.

Stop here and wait for approval.

---

## 7. Phase B: frontend foundation

**Goal:** a running Vite app with tokens, theming, the API client and all components, reviewable on a dev-only page.

### 7.1 Steps

1. Scaffold a React and TypeScript app in `frontend/` with Vite, using the exact versions in Section 5.2. `strict: true` in `tsconfig`.
2. Add `"gen:api": "openapi-typescript ../contract/openapi.json -o src/api/schema.d.ts"`. Run it and commit the output.
3. Configure the Vite dev proxy so `/api` goes to `http://localhost:8000` when mocks are off.
4. Write `src/styles/tokens.css` from the tables in `DESIGN.md` Sections 3, 5 and 6, then the `@theme inline` mapping in the Tailwind entry stylesheet (`DESIGN.md` Section 11).
5. Load both fonts from the `@fontsource-variable` packages.
6. Add the inline theme script to the `<head>` of `index.html` (`DESIGN.md` Section 11, points 3 to 6).
7. **Money helpers** (`src/lib/money.ts`): parse, validate, compare in integer sen with `BigInt`, format with `Intl.NumberFormat("en-MY", { style: "currency", currency: "MYR" })`. Unit tests cover rounding edges, the RM 10,000 cap and rejected input.
8. **API client** (`src/lib/api.ts`): one `openapi-fetch` client, `AbortSignal.timeout(5000)` on every call, and a `classify()` function that turns any result into the outcome states in `SCREENS.md` Section 2.2. Unit tests cover every row of that table.
9. **Query client**: TanStack Query with `retry: false` for queries and mutations and `refetchOnWindowFocus: false`.
10. **Components** from `DESIGN.md` Section 10, native elements first.
11. **Dev-only page** at `/dev/components`, showing every component in every state, with a theme switch. It is only registered when `import.meta.env.DEV` is true, so it is not in the production bundle.

### 7.2 Checkpoint B

Acceptance:

1. `npm run build`, `npm run typecheck` (`tsc --noEmit`) and `npm test` pass.
2. These searches return nothing outside the allowed places:
   1. A raw hex colour outside `src/styles/tokens.css`.
   2. `dark:` in any component.
   3. `type="number"` anywhere.
   4. `parseFloat(`, `Number(` or unary `+` applied to a money value.
3. The production bundle does not contain the `/dev/components` route.
4. The checkpoint report includes a short list of what the reviewer should look at on `/dev/components` in both themes.

Stop here and wait for approval.

---

## 8. Phase C: screens

**Goal:** all nine routes from `SCREENS.md`, running against MSW mocks, with every failure state reachable.

### 8.1 Steps

1. **MSW** starts only when `VITE_API_MOCK=true`. Handlers are typed from `schema.d.ts`. Fixtures include one active account with history, a second account to send to, notifications and a service status list.
2. **Scenario switcher** in a dev toolbar with the eight scenarios in `SCREENS.md` Section 2.3, saved in `sessionStorage`.
3. **Debug detail** controlled by `import.meta.env.DEV` or `VITE_DEBUG=true`, independent of the mock flag (`SCREENS.md` Section 2.3).
4. **Shell**: header, navigation, active account picker (`SCREENS.md` 1.8), notification bell, theme toggle, banners.
5. **Run lock and read freeze** (`SCREENS.md` 1.6), driven by L1 polling.
6. **Read-your-writes store** (`SCREENS.md` 1.7).
7. **Outcome state machine** shared by `/send` and `/topup` (`SCREENS.md` Section 2), with the session attempts list (2.4).
8. **Routes 4.1 to 4.9**, in the order listed in `SCREENS.md`.
9. **Tests**: the outcome state machine (every transition in 2.1), the read-your-writes rule (an older `updated_at` is ignored) and the read freeze (no request except L1 while `running`).

### 8.2 Checkpoint C

Acceptance:

1. Build, typecheck and tests pass, and the Phase B searches still return nothing.
2. With mocks on, each scenario was walked through on `/send` and `/topup`. The report states what each one showed:

| Scenario | Expected on `/send` |
|---|---|
| `normal` | Transfer sent, new balance, receipt link |
| `slow` | Loading state for about 4s, then sent |
| `timeout` | Status unknown, "Check status" |
| `db-unavailable` | Transfer failed, "No money moved" |
| `upstream-unavailable` | Transfer failed, account check message |
| `network-error` | Status unknown, "Check status" |
| `replica-lag` | Balance keeps the value from the transfer response |
| `run-active` | Run-lock banner, Send disabled, no requests except L1 |

3. Keyboard-only pass through `/send`, including the review dialog.
4. Both themes checked on every route.

Stop here and wait for approval. The next step, the real services and the local Patroni stack, gets its own brief.

---

## 9. Reporting back: implementation notes

The notes keep the design discussion in claude.ai and the code in sync. The user copies the checkpoint reports back into that discussion, so write them to be read without the code open.

### 9.1 File

`docs/dev-notes/IMPLEMENTATION_NOTES.md`. Create it in your first action with this header:

```markdown
# Implementation notes

## Current state
- Phase: A
- Last checkpoint: none
- Waiting on the user: nothing yet
- Open review items: none

## Entries
```

Keep **Current state** up to date. It is the one block the user reads first.

### 9.2 Entry types

| Type | Use it when |
|---|---|
| Decision | You chose something the specs don't cover (a library API, a file split, a naming scheme) |
| Assumption | You filled a gap with a guess that someone should confirm |
| Spec gap | The specs are silent or ambiguous and you had to stop or guess |
| Spec change request | Following a spec would be wrong or impossible, and you propose a change. Do not apply it until approved |
| Deviation candidate | The change could affect measurement or contradict the submitted report (see Section 3, rule 8) |
| Dependency added | Any new package, with its pinned version and why |
| Known issue | Something that works but is wrong, slow or fragile, left for later |

### 9.3 Entry format

```markdown
### CC-007 · Decision · Phase B · 2026-09-27
- **What:** Tabs use a roving tabindex with arrow-key handling.
- **Why:** DESIGN.md 10.4 requires arrow keys; no native element exists.
- **Alternatives:** A radio group styled as tabs (rejected: wrong semantics for panels).
- **Affects:** src/components/Tabs.tsx
- **Needs review:** No
```

Rules:

1. Number entries in order (`CC-001`, `CC-002`, ...) and never reuse a number.
2. Write the entry when you make the choice, not at the end of the phase.
3. Never edit or delete an old entry. If something changes, add a new entry that says which one it supersedes.
4. Deviation candidates and spec change requests always have **Needs review: Yes** and are listed under "Open review items" in Current state.
5. Small, obvious choices (a variable name, a CSS class order) don't need an entry. If you would want to know about it after coming back in a week, it does.

### 9.4 Checkpoint report

At the end of each phase, append this section to the notes file and print it in the chat:

```markdown
## Checkpoint A report · 2026-09-27
1. **Built:** what exists now, in a few lines.
2. **Acceptance:** each check, the command run, pass or fail.
3. **Needs review:** entry IDs, deviation candidates first.
4. **Open questions:** anything blocking the next phase.
5. **Differs from the brief:** anything done differently from this file, with the entry ID.
6. **Next phase needs:** inputs or decisions required before starting.
```

---

## 10. Out of scope

Do not build these, even partly:

1. The real Account, Transaction, Query and Notification services, and any database code.
2. The local Patroni, etcd and PgBouncer stack.
3. The Load Generator, Audit Service, Experiment Control API and the predictive control plane.
4. Terraform, Helm, Kubernetes manifests, Chaos Mesh and the observability stack.
5. Login, PINs, real notifications, websockets, multi-currency and any feature marked Defer or Reject in the specs.

If a step seems to need one of these, log a spec gap and ask.

---

## 11. First action

1. Read `frontend/DESIGN.md`, `frontend/SCREENS.md` and this file in full.
2. Add Section 3 to the root `CLAUDE.md`.
3. Create `docs/dev-notes/IMPLEMENTATION_NOTES.md` with the header in Section 9.1.
4. Log `CC-001` as a Decision recording the Node, Python, npm and `uv` versions on this machine.
5. List any conflicts or questions you found while reading. If there are none, start Phase A step 1.
