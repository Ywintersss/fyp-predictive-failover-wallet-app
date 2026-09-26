# Implementation notes

## Current state
- Phase: B complete, waiting for approval
- Last checkpoint: B (2026-09-26)
- Waiting on the user: Checkpoint B approval, decision on CC-037
- Open review items: CC-037

## Entries

### CC-001 · Decision · Phase A · 2026-09-26
- **What:** Toolchain on this machine: Node 25.2.1, npm 11.6.2, Python 3.13.9, uv 0.12.19 (installed with `python -m pip install uv==0.12.19`), git 2.52.0.
- **Why:** Brief Section 11 step 4. uv was missing and was installed pinned, with the user's approval.
- **Alternatives:** Installing uv through winget or the standalone installer (not needed; pip install is pinned and reproducible).
- **Affects:** All phases
- **Needs review:** No

### CC-002 · Spec change request · Phase A · 2026-09-26
- **What:** Use Node 25.2.1 instead of Node 24 LTS (at least 24.15). `.nvmrc` will say `25`.
- **Why:** Node 25 is what this machine has, and the user chose to use it for all phases. Brief Section 5.1 requires 24 LTS.
- **Alternatives:** Install Node 24 LTS through nvm-windows or fnm (declined by the user).
- **Affects:** `.nvmrc`, `frontend/package.json` engines, Phase B and C builds. Risk: packages that declare `engines` for 22 or 24 only may warn. Node 25 is not an LTS line.
- **Needs review:** Yes

### CC-003 · Decision · Phase A · 2026-09-26
- **What:** Moved `DESIGN.md` and `SCREENS.md` from the repository root into `frontend/`. All work is committed directly on `main`, one commit per step, with no feature branches or worktrees.
- **Why:** The brief (Sections 2 and 4) expects the specs in `frontend/`. The user chose to work on `main`.
- **Alternatives:** Leave the specs at the root; work on a phase branch (both declined by the user).
- **Affects:** `frontend/DESIGN.md`, `frontend/SCREENS.md`, git workflow
- **Needs review:** No

### CC-004 · Spec gap · Phase A · 2026-09-26
- **What:** Error code enum gets two codes not listed in SCREENS.md 2.2: `TRANSACTION_NOT_FOUND` (404 from T3 and Q4) and `INTERNAL_ERROR` (500). The RM 10,000 top-up cap and zero amounts return 422 `VALIDATION_ERROR`.
- **Why:** SCREENS.md 2.2 lists no code for a missing transaction or a server fault. The UI still classifies any unlisted status as `unknown`.
- **Alternatives:** A generic `NOT_FOUND` code (rejected: T3's 404 drives the `not_sent` state, so it should be explicit).
- **Affects:** `contract/wallet_contract/errors.py`
- **Needs review:** No (approved by the user in chat)

### CC-005 · Decision · Phase A · 2026-09-26
- **What:** `MoneyIn` keeps exactly the regex in the brief, which accepts `"0"`. The T1 and T2 amount fields add a greater-than-zero check that returns `VALIDATION_ERROR`.
- **Why:** The brief's test list requires `MoneyIn` to accept the regex as written. SCREENS.md 4.2 requires amounts above zero.
- **Alternatives:** Change the regex to exclude zero (rejected: alters a specified type).
- **Affects:** `contract/wallet_contract/money.py`, transfer and top-up models
- **Needs review:** No (approved by the user in chat)

### CC-006 · Decision · Phase A · 2026-09-26
- **What:** FastAPI's default 422 (`HTTPValidationError`) is replaced by the error envelope, both in the exception handler and in the OpenAPI output.
- **Why:** The brief requires every write route to document 422 with the envelope. The default schema would leave a second, conflicting 422 shape in the generated types.
- **Alternatives:** None that meet the brief.
- **Affects:** `contract/wallet_contract/app.py`, `openapi.json`
- **Needs review:** No

### CC-007 · Decision · Phase A · 2026-09-26
- **What:** Cursor-paginated lists (Q1, Q3, N2) respond with `{ items, next_cursor }`, where `next_cursor` is null on the last page. N2 also carries `unread_count` (G3).
- **Why:** SCREENS.md defines cursors but not the list shape.
- **Alternatives:** Link headers (rejected: harder to type through openapi-typescript).
- **Affects:** Query and notification models
- **Needs review:** No (approved by the user in chat)

### CC-008 · Assumption · Phase A · 2026-09-26
- **What:** Top-ups are rows in `transactions` with `direction: topup`, so T3 (`GET /api/transactions/{id}`) resolves both transfers and top-ups.
- **Why:** SCREENS.md 4.3 says top-ups use the same outcome model, whose `checking` state calls T3.
- **Alternatives:** A separate top-up lookup endpoint (rejected: not in the endpoint list).
- **Affects:** T3 response model, outcome state machine
- **Needs review:** No (approved by the user in chat)

### CC-009 · Spec gap · Phase A · 2026-09-26
- **What:** Top-up failure copy is "Top-up failed. No money moved." The 409 message on `/topup` says "top-up ID" instead of "transfer ID".
- **Why:** SCREENS.md 2.2 only gives transfer wording.
- **Alternatives:** Reuse the transfer wording (rejected: wrong noun on the top-up screen).
- **Affects:** Phase C outcome component
- **Needs review:** No (approved by the user in chat)

### CC-010 · Dependency added · Phase A · 2026-09-26
- **What:** `openapi-spec-validator` as a pinned dev dependency of `contract/` (exact version recorded when installed in Phase A step 1).
- **Why:** Checkpoint A acceptance 3 requires validating the spec as OpenAPI 3.1.
- **Alternatives:** An npm validator such as Redocly CLI (rejected: adds Node to the Python contract package).
- **Affects:** `contract/pyproject.toml`
- **Needs review:** No (approved by the user in chat)

### CC-011 · Dependency added · Phase A · 2026-09-26
- **What:** `contract/` dependencies: `fastapi==0.141.1`, `pydantic==2.13.5` (runtime); `pytest==9.1.1`, `httpx==0.28.1` (FastAPI TestClient), `openapi-spec-validator==0.9.0` (dev); `hatchling==1.32.4` (build backend). Supersedes the "version recorded later" part of CC-010.
- **Why:** Brief Section 5.3 fixes fastapi and pydantic. pytest is required by step 10. httpx is required by `fastapi.testclient`. hatchling builds the flat `wallet_contract/` layout without a `src/` folder.
- **Alternatives:** `uv_build` backend (rejected: expects `src/` layout by default).
- **Affects:** `contract/pyproject.toml`, `contract/uv.lock`
- **Needs review:** No

### CC-012 · Decision · Phase A · 2026-09-26
- **What:** Root `.gitattributes` forces LF for all text files.
- **Why:** git on this machine converts to CRLF, which would make `openapi.json` and `schema.d.ts` show diffs after regeneration.
- **Alternatives:** Per-machine `core.autocrlf` setting (rejected: not versioned).
- **Affects:** Whole repository
- **Needs review:** No

### CC-013 · Decision · Phase A · 2026-09-26
- **What:** `MoneyOut` accepts only a `Decimal` or a decimal string with up to 4 places. It rejects ints, floats, bools, NaN, negatives (including `-0`) and Decimals with more than 4 places instead of rounding them.
- **Why:** Silent rounding would hide a bug in a real service. The string path lets `MoneyOut` also type the internal N1 payload, where amounts arrive as `"250.0000"`.
- **Alternatives:** Quantize and accept anything (rejected: hides precision loss).
- **Affects:** `contract/wallet_contract/money.py`
- **Needs review:** No

### CC-014 · Decision · Phase A · 2026-09-26
- **What:** Request models use `extra="forbid"`. Path parameters are named `account_id` and `transaction_id` instead of `id`. `owner_name` is trimmed, then must be 1 to 80 characters.
- **Why:** Unknown fields in a money request are more likely a client bug than intent. Named path parameters read clearly in generated `openapi-fetch` calls. A whitespace-only name would pass a plain length check.
- **Alternatives:** Ignore extra fields (Pydantic default).
- **Affects:** `contract/wallet_contract/models/`
- **Needs review:** No

### CC-015 · Assumption · Phase A · 2026-09-26
- **What:** The Q3 `direction` filter takes `sent` or `received`. Omitted means all rows. `received` excludes top-ups, so top-ups appear only on the All tab.
- **Why:** SCREENS.md 4.4 has All, Sent and Received tabs and a separate top-up badge, but does not say where top-ups belong.
- **Alternatives:** Count top-ups as received.
- **Affects:** `DirectionFilter`, Phase C activity tabs
- **Needs review:** Yes

### CC-016 · Decision · Phase A · 2026-09-26
- **What:** N3 takes `{ account_id, up_to_id }` and marks read every notification for that account created at or before `up_to_id`. An unknown `up_to_id` returns 422 `VALIDATION_ERROR`. It returns the new `unread_count`.
- **Why:** SCREENS.md 4.6 says N3 is called with the newest ID shown. UUIDs do not sort, so the server orders by the row's `created_at`.
- **Alternatives:** A list of IDs to mark (rejected: grows with the page).
- **Affects:** `MarkReadRequest`, `MarkReadResult`
- **Needs review:** No

### CC-017 · Decision · Phase A · 2026-09-26
- **What:** T2 documents 503 `UPSTREAM_UNAVAILABLE` as well as `DB_UNAVAILABLE`, on the assumption that a top-up also runs the Account Service existence check.
- **Why:** Keeps T1 and T2 symmetric, so the shared outcome model needs no special case.
- **Alternatives:** T2 lists only `DB_UNAVAILABLE`.
- **Affects:** T2 route responses
- **Needs review:** Yes

### CC-018 · Dependency added · Phase A · 2026-09-26
- **What:** Dev dependency `httpx==0.28.1` replaced by `httpx2==2.13.1`. Supersedes the httpx part of CC-011.
- **Why:** The Starlette version pulled in by FastAPI 0.141.1 imports `httpx2` for `TestClient` and emits a deprecation warning when it falls back to `httpx`.
- **Alternatives:** Keep `httpx` and ignore the warning (rejected: noisy test output, and the fallback may be removed).
- **Affects:** `contract/pyproject.toml`, `contract/uv.lock`
- **Needs review:** No

### CC-019 · Decision · Phase A · 2026-09-26
- **What:** Stub routes return 501 with the envelope and code `INTERNAL_ERROR`. 501 is not documented in the spec.
- **Why:** The brief asks for 501 from every route. A `NOT_IMPLEMENTED` code would leak a stub-only value into the enum the UI classifies.
- **Alternatives:** Add `NOT_IMPLEMENTED` to `ErrorCode` (rejected for the reason above).
- **Affects:** `contract/wallet_contract/app.py`
- **Needs review:** No

### CC-020 · Decision · Phase A · 2026-09-26
- **What:** Tests were committed with the brief step they cover (money tests in step 2, route and schema tests in step 7, determinism in step 8). The step 10 commit adds the OpenAPI 3.1 validation test.
- **Why:** Test-first development needs each test in place before its code. Holding all tests to step 10 would mean writing code untested for eight commits.
- **Alternatives:** All tests in one step 10 commit, as the brief's step list implies.
- **Affects:** `contract/tests/`, commit history
- **Needs review:** No

### CC-021 · Decision · Phase A · 2026-09-26
- **What:** The money and month patterns use `[0-9]` instead of `\d`. `MONEY_IN_PATTERN` is now `^(0|[1-9][0-9]{0,14})(\.[0-9]{1,2})?$`.
- **Why:** Python's `re` and pydantic-core treat `\d` as any Unicode digit, so `"1٤"` validated as 14 and `month=２０２６-09` was accepted. The published pattern is read by JavaScript as ASCII-only. `[0-9]` makes server and contract agree. Found by the final Phase A review.
- **Alternatives:** Compile with `re.ASCII` (rejected: does not change the published pattern or pydantic's Rust regex).
- **Affects:** `contract/wallet_contract/money.py`, `contract/wallet_contract/models/query.py`, `openapi.json`
- **Needs review:** Yes, because it changes how the brief's Section 6.1 regex is written, though not what it means for ASCII input

### CC-022 · Spec gap · Phase A · 2026-09-26
- **What:** The T3 and Q4 `Transaction` carries account IDs but no owner names. SCREENS.md 4.5 shows "from" and "to" on the receipt, so a receipt opened through Q4 can only show IDs unless the UI makes extra Q2 calls.
- **Why:** Found by the final Phase A review. Not changed yet because it adds fields to a documented contract.
- **Alternatives:** (a) Add nullable `from_name` and `to_name` to `Transaction`. (b) Keep IDs and let Phase C look names up with Q2.
- **Affects:** `Transaction` model, Phase C receipt route
- **Needs review:** Yes

## Checkpoint A report · 2026-09-26
1. **Built:** `contract/` is a uv package, `wallet_contract`. It has string money types (`MoneyIn`, `MoneyOut`), the error envelope with 10 codes, and models for all 16 public endpoints grouped by service, with G1 to G9 applied. The internal N1 model is excluded from the public spec. A stub FastAPI app returns 501 with the envelope on every route and declares every success and error response. A deterministic export script writes the committed `contract/openapi.json`. The README holds the regeneration steps and the backend rules. A fresh reviewer checked the whole phase and found no critical issues and 2 important ones. Both are fixed test-first (CC-021, plus JSON error media types on Q6).
2. **Acceptance:**
   - `uv run pytest`: 87 passed. Pass.
   - `uv run python scripts/export_openapi.py` run twice, then `git status --porcelain openapi.json` is empty. Pass.
   - OpenAPI 3.1 validation with `openapi-spec-validator` 0.9.0. Pass.
   - No em dashes in the notes or the contract README. Pass.
   - Endpoints:

     | Method | Path | Responses |
     |---|---|---|
     | POST | `/api/accounts` (A1) | 200, 201, 409, 422, 500, 503 |
     | GET | `/api/accounts/{account_id}` (A2) | 200, 404, 422, 500, 503 |
     | POST | `/api/transfers` (T1) | 200, 201, 404, 409, 422, 500, 503 |
     | POST | `/api/topups` (T2) | 200, 201, 404, 409, 422, 500, 503 |
     | GET | `/api/transactions/{transaction_id}` (T3) | 200, 404, 422, 500, 503 |
     | GET | `/api/query/accounts` (Q1) | 200, 422, 500, 503 |
     | GET | `/api/query/accounts/{account_id}` (Q2) | 200, 404, 422, 500, 503 |
     | GET | `/api/query/accounts/{account_id}/transactions` (Q3) | 200, 404, 422, 500, 503 |
     | GET | `/api/query/transactions/{transaction_id}` (Q4) | 200, 404, 422, 500, 503 |
     | GET | `/api/query/accounts/{account_id}/summary` (Q5) | 200, 404, 422, 500, 503 |
     | GET | `/api/query/accounts/{account_id}/export.csv` (Q6) | 200 (text/csv), 404, 422, 500, 503 |
     | GET | `/api/query/accounts/{account_id}/recipients` (Q7) | 200, 404, 422, 500, 503 |
     | GET | `/api/notifications` (N2) | 200, 422, 500, 503 |
     | POST | `/api/notifications/read` (N3) | 200, 422, 500, 503 |
     | GET | `/api/loadgen/status` (L1) | 200, 500 |
     | GET | `/api/status/{service}` (S1) | 200, 422, 500 |

     All error responses use the envelope as `application/json`. 501 from the stub is not documented (CC-019).
3. **Needs review:** No deviation candidates in Phase A. Nothing touches timeouts, retries, pooling or the write path at runtime. Spec change request: CC-002 (Node 25). Needs a decision: CC-022 (receipt has no party names). Assumptions and decisions to confirm: CC-015 (Q3 `received` excludes top-ups), CC-017 (T2 documents `UPSTREAM_UNAVAILABLE`), CC-021 (`[0-9]` instead of `\d` in the brief's regex).
4. **Open questions:** CC-022. Option (a) adds `from_name` and `to_name` to `Transaction` now, before Phase B generates types. Option (b) leaves the lookup to Phase C.
5. **Differs from the brief:** Node 25 instead of 24 LTS (CC-002). Specs moved into `frontend/` and work committed on `main` (CC-003). Two extra error codes (CC-004). Tests committed with their step rather than all in step 10 (CC-020). `[0-9]` in place of `\d` (CC-021). `httpx2` used for the test client (CC-018). A root `.gitignore` was added in step 1. The review fixes are in an extra commit, `phase-a/review`.
6. **Next phase needs:** approval of this checkpoint, a decision on CC-002 and CC-022, and confirmation of CC-015 and CC-017. The Phase B plan is written after approval.

Deferred minor findings from the review, left for later unless you want them now:
- 404, 405 and unhandled 500 bodies from the stub do not use the envelope. The UI classifies them as `unknown`, so this is safe.
- `MonthSummary.time_zone` is optional in the schema because it has a default.
- The idempotency rule does not define "same payload" (validated values or raw bytes).
- `format: uuid4` is not a standard JSON Schema format.
- Operation IDs are FastAPI's defaults.

### CC-023 · Decision · Phase A · 2026-09-26
- **What:** Supersedes CC-002, which the user rejected at Checkpoint A. Node 24 LTS as the brief says, managed by fnm 1.39.0 (installed with `winget install Schniz.fnm`). Installed Node v24.21.0 with npm 11.19.0. `.nvmrc` at the repo root contains `24`. The global Node 25.2.1 stays installed. fnm switches on `cd` through new profile files: `Documents/PowerShell/Microsoft.PowerShell_profile.ps1`, `Documents/WindowsPowerShell/Microsoft.PowerShell_profile.ps1` and `~/.bashrc`, each using `--use-on-cd --version-file-strategy=recursive` so `frontend/` finds the root `.nvmrc`.
- **Why:** Node 25 lost security support on 1 June 2026, and the pinned vitest 5.0.2 and jsdom 30.1.1 declare engines that exclude it.
- **Alternatives:** nvm-windows (not chosen by the user).
- **Affects:** `.nvmrc`, `CLAUDE.md`, local shell profiles. Shells opened before the install need a restart to see `fnm` on PATH.
- **Needs review:** No

### CC-024 · Decision · Phase A · 2026-09-26
- **What:** Supersedes CC-022 with option (a), chosen by the user. `Transaction` (T3 and Q4) gains `from_name` (string or null, null for a top-up) and `to_name` (required string). Names come from a join to the accounts at query time and are not stored on the transaction row.
- **Why:** The receipt (SCREENS.md 4.5) shows from and to. Adding the names before Phase B generates types avoids extra Q2 calls in Phase C.
- **Alternatives:** Look names up with Q2 in Phase C (option b, not chosen).
- **Affects:** `contract/wallet_contract/models/transactions.py`, `openapi.json`, README rule for the real services
- **Needs review:** No

### CC-025 · Spec change request · Phase A · 2026-09-26
- **What:** Supersedes CC-015. Approved by the user at the Checkpoint A review and applied. Activity tabs become All, Money in and Money out. The Q3 `direction` filter takes `in` (received transfers and top-ups) or `out` (sent transfers). Q5 `money_in` includes top-ups, and its schema description says so. SCREENS.md 4.1 and 4.4 are updated, and Section 5 gains row G10.
- **Why:** CC-015 left top-ups visible only under All. Money in and Money out cover every row.
- **Alternatives:** Keep Sent and Received with top-ups under All (CC-015, replaced).
- **Affects:** `frontend/SCREENS.md` 4.1, 4.4 and Section 5; `DirectionFilter`; `MonthSummary`; Q3 description; `openapi.json`; Phase C activity tabs
- **Needs review:** No (approved)

### CC-026 · Decision · Phase A · 2026-09-26
- **What:** Supersedes CC-017, which the user rejected. T2 does not call the Account Service. Existence is checked inside the top-up transaction (`UPDATE ... RETURNING`; zero rows means 404 `ACCOUNT_NOT_FOUND`). T2 no longer documents 503 `UPSTREAM_UNAVAILABLE`. The rule is in the T2 description and in `contract/README.md`. The README also gains rules for the joined names (CC-024) and the in and out filters (CC-025).
- **Why:** A top-up touches one account, so a separate existence call adds a network hop and a failure mode for nothing.
- **Alternatives:** Keep T1 and T2 symmetric (CC-017, rejected).
- **Affects:** `contract/wallet_contract/app.py`, `contract/README.md`, `openapi.json`. Phase C: `UPSTREAM_UNAVAILABLE` copy applies to `/send` only.
- **Needs review:** No

### CC-027 · Decision · Phase A · 2026-09-26
- **What:** CC-021 approved by the user at the Checkpoint A review. The money and month patterns keep `[0-9]` in place of `\d`.
- **Why:** Recorded so CC-021 no longer shows as open.
- **Alternatives:** None.
- **Affects:** None beyond CC-021
- **Needs review:** No

### CC-028 · Decision · Phase A · 2026-09-26
- **What:** The idempotency rule defines "same payload": payloads are compared on validated values, with amounts compared as Decimal, so "250.5" equals "250.50". The README adds that an omitted optional field and an explicit null are the same value, which follows from comparing validated values. The rule is in the T1, T2 and A1 descriptions and in `contract/README.md`.
- **Why:** Deferred minor finding from the Phase A review, which the user asked to fix at Checkpoint A. A backend that hashed raw bodies would return 409 on a harmless re-send.
- **Alternatives:** Compare raw bytes (rejected by the user's decision).
- **Affects:** `contract/wallet_contract/idempotency.py`, `contract/README.md`, `openapi.json`
- **Needs review:** No

### CC-029 · Decision · Phase A · 2026-09-26
- **What:** Client-generated IDs (T1, T2, A1 `id`) publish `format: uuid` instead of the non-standard `uuid4`. Validation still requires version 4, and the description says UUIDv4.
- **Why:** Deferred minor finding from the Phase A review, which the user asked to fix. Strict JSON Schema validators reject unknown formats.
- **Alternatives:** Keep `uuid4` (rejected).
- **Affects:** `contract/wallet_contract/idempotency.py` (`ClientId`), request models, `openapi.json`
- **Needs review:** No

### Checkpoint A addendum · 2026-09-26
Review decisions applied, each logged as a superseding entry:
- CC-002 rejected: Node 24 LTS through fnm, v24.21.0 installed, `.nvmrc` is `24` (CC-023).
- CC-022 option (a): `Transaction` gains `from_name` (null for top-ups) and `to_name`, joined at query time (CC-024).
- CC-015 replaced by an approved spec change: tabs All, Money in, Money out; Q3 `direction` is `in` or `out`, and `in` and Q5 `money_in` include top-ups. SCREENS.md 4.1, 4.4 and G10 updated (CC-025).
- CC-017 rejected: T2 checks existence inside its own transaction and no longer documents `UPSTREAM_UNAVAILABLE` (CC-026).
- CC-021 approved (CC-027).
- Deferred minors fixed: "same payload" defined (CC-028), `format: uuid` for client IDs (CC-029). The other three stay deferred.

Acceptance rerun: `uv run pytest` 103 passed. Export twice, no diff on `openapi.json`. OpenAPI 3.1 valid. No em dashes in the notes, the contract README or SCREENS.md. T2 responses are now 200, 201, 404, 409, 422, 500, 503, with 503 limited to `DB_UNAVAILABLE`. All other endpoint codes are unchanged from the table above. Tagged `checkpoint-a` on main.

### CC-030 · Dependency added · Phase B · 2026-09-26
- **What:** `frontend/` dependencies, installed with `--save-exact`. Runtime: `react` 19.3.0, `react-dom` 19.3.0, `react-router` 8.4.0, `@tanstack/react-query` 5.104.0, `openapi-fetch` 0.17.0, `lucide-react` 1.48.0, `@fontsource-variable/plus-jakarta-sans` 5.3.0, `@fontsource-variable/jetbrains-mono` 5.3.0. Dev: `vite` 8.3.1, `@vitejs/plugin-react` 6.1.1, `tailwindcss` 4.3.3, `@tailwindcss/vite` 4.3.3, `typescript` 5.9.3, `openapi-typescript` 7.13.0, `vitest` 5.0.2, `jsdom` 30.1.1, `@testing-library/react` 16.3.3, `@testing-library/dom` 10.4.2, `@testing-library/jest-dom` 7.0.1, `@types/react` 19.3.0, `@types/react-dom` 19.3.0, `@types/node` 24.19.0 (latest 24.x on 2026-09-26). `.npmrc` sets `save-exact=true` and `engine-strict=true`. `msw` 2.15.0 is deferred to Phase C, where it is first used.
- **Why:** Brief Section 5.2. `@testing-library/user-event` is not in the brief, so keyboard tests use `fireEvent`.
- **Alternatives:** Install `msw` now (rejected: unused until Phase C).
- **Affects:** `frontend/package.json`, `frontend/package-lock.json`, `frontend/.npmrc`
- **Needs review:** No

### CC-031 · Decision · Phase B · 2026-09-26
- **What:** `src/test/setup.ts` adds test-only stand-ins for browser APIs that jsdom 30.1.1 lacks: `window.matchMedia`, and `HTMLDialogElement.prototype.showModal` and `close`. Tests of pure logic (`money`, `api`, `schema`, `tokens`, `guards`) run in Vitest's `node` environment, because jsdom's `AbortSignal` is not accepted by Node's `Request`.
- **Why:** Checked on 2026-09-26: jsdom 30.1.1 has no `showModal`, `close`, `showPopover` or `matchMedia`.
- **Alternatives:** A browser test runner (rejected: new dependency, and the brief pins jsdom).
- **Affects:** `frontend/src/test/setup.ts`, test file headers
- **Needs review:** No

### CC-032 · Decision · Phase B · 2026-09-26
- **What:** Named spacing keys (`--spacing-xs` to `--spacing-xl`) are mapped as DESIGN.md 6 asks, so `p-md` and `gap-lg` work. Tailwind 4.3 then also resolves `max-w-md`, `w-md`, `size-md` and the like to the spacing value (checked: `max-w-md` became 16px). Containers therefore use named keys `max-w-form` (560px) and `max-w-table` (960px), and a guard test bans the colliding size utilities. `@theme { --color-*: initial; }` removes Tailwind's default palette, so only semantic colours exist (checked: no `--color-red-500` in the built CSS).
- **Why:** DESIGN.md 6 asked to confirm the `--spacing-*` behaviour against Tailwind 4.3 during setup.
- **Alternatives:** Spacing under a prefix such as `--spacing-vl-md` (rejected: DESIGN.md names `p-md` and `gap-lg`).
- **Affects:** `frontend/src/styles/index.css`, `frontend/src/test/guards.test.ts`
- **Needs review:** No

### CC-037 · Spec change request · Phase B · 2026-09-26
- **What:** DESIGN.md 3.2 lists light `danger-fg` / `danger-bg` (`#dc2626` on `#fef2f2`) at 4.83:1. Measured, it is 4.41:1, below the 4.5:1 text target. The 4.83 figure is `#dc2626` on white. Dark (6.21) and the other status pairs pass. Proposal: add primitive `red-700` `#b91c1c` and use it for light `danger-fg` only (about 5.9:1 on `danger-bg`, about 6.5:1 on white). `danger-fill` stays `red-600`, so the danger button is unchanged. Update the DESIGN.md 3.1 and 3.2 tables in the same change.
- **Why:** Danger alert headings, field errors and the Failed badge all put `danger-fg` text on `danger-bg` or surfaces. DESIGN.md 12.10 requires 4.5:1 for text.
- **Alternatives:** Lighten `danger-bg` (rejected: it is already near white and cannot gain enough). Accept the shortfall (fails DESIGN.md 12.10).
- **Affects:** `frontend/DESIGN.md` 3.1 and 3.2, `frontend/src/styles/tokens.css`. Until decided, `tokens.css` keeps the DESIGN.md values and `tokens.test.ts` records the pair as a known shortfall with a 4.4 floor.
- **Needs review:** Yes

### CC-033 · Decision · Phase B · 2026-09-26
- **What:** The theme script in `index.html` is plain JavaScript, the one exception to "TypeScript only". `src/lib/theme.test.ts` executes the exact script text and checks that it agrees with `theme.ts` for every stored value, for a missing value and for storage that throws.
- **Why:** DESIGN.md 11.4 requires the theme to be set before first paint. The bundle loads too late, and an inline script cannot be TypeScript.
- **Alternatives:** Set the theme in React (rejected: DESIGN.md 13.8, white flash).
- **Affects:** `frontend/index.html`, `frontend/src/lib/theme.ts`
- **Needs review:** No

### CC-035 · Decision · Phase B · 2026-09-26
- **What:** The 5s timeout is added by an openapi-fetch middleware on the single client, so no call can skip it. `classify()` implements SCREENS.md 2.2 for write requests: a status and code must both match a row, otherwise the result is `unknown`. A 200 or 201 counts as `sent` only when a JSON object came back. A thrown `SyntaxError` (unreadable body) is `unknown` with kind `unparseable`. `runRequest()` records the debug fields of SCREENS.md 2.3. The T3 "Check status" mapping (`not_sent` on 404) and the read-side connection-lost rule are Phase C.
- **Why:** Brief step 8 and SCREENS.md 2.2. A middleware makes rule 3 impossible to forget at a call site.
- **Alternatives:** Pass `signal` at every call site (rejected: easy to miss one).
- **Affects:** `frontend/src/lib/api.ts`
- **Needs review:** No

### CC-034 · Decision · Phase B · 2026-09-26
- **What:** Brief step 10 (components) is committed as six commits, `phase-b/10a` to `phase-b/10f`, one per DESIGN.md 10 group.
- **Why:** About 40 components in one commit would be too large to review. Each commit still names the phase and the step.
- **Alternatives:** One `phase-b/10` commit.
- **Affects:** Commit history
- **Needs review:** No

### CC-036 · Decision · Phase B · 2026-09-26
- **What:** Dropdown menu and popover use the native `popover` attribute with `popoverTarget` on a real button. A small hook places the popover under its trigger on the `toggle` event. The browser keeps open, close, Escape and light dismiss. The dropdown is a list of buttons, not `role="menu"`, because a menu role promises arrow-key behaviour DESIGN.md does not ask for. The tooltip is CSS-only on hover and focus. The dialog subscribes to its `close` event once and reads the latest `onClose` from a ref, so a re-render can never leave it without a listener.
- **Why:** DESIGN.md 10.4 asks for the popover attribute. CSS anchor positioning is not relied on.
- **Alternatives:** A positioning library (rejected: new dependency).
- **Affects:** `frontend/src/components/disclosure/`
- **Needs review:** No

### CC-038 · Decision · Phase B · 2026-09-26
- **What:** Fixes from the final Phase B review. (1) Money display truncates to whole sen (`roundingMode: "trunc"`), matching `apiMoneyToSen`, so a balance of 1250.0050 shows RM 1,250.00 and never more than can be spent. The plan had pinned half-expand rounding; that test was corrected. (2) Amount input accepts commas only as thousands separators and rejects inner spaces, so "12,50" is an error, not RM 1,250.00. (3) `Dialog` calls `onClose` only when the user dismisses it; a close caused by the `open` prop returns focus but does not call back, so it cannot undo a newer parent state. The jsdom stub now dispatches `close` asynchronously, as browsers do. (4) Theme state is one module-level store read with `useSyncExternalStore`, with a single OS listener, and each `ThemeToggle` gets a unique radio group name, so several toggles on one page agree.
- **Why:** Found by the final Phase B review. (1) and (2) affect the money a person sees or sends; (3) would let a late close erase an `unknown` outcome in Phase C.
- **Alternatives:** For (1), round the check up instead (rejected: shows money that is not there).
- **Affects:** `frontend/src/lib/money.ts`, `frontend/src/lib/theme.ts`, `frontend/src/components/disclosure/Dialog.tsx`, `frontend/src/components/actions/ThemeToggle.tsx`, `frontend/src/test/setup.ts`
- **Needs review:** No

## Checkpoint B report · 2026-09-26
1. **Built:** `frontend/` is a Vite 8.3.1, React 19.3.0, TypeScript 5.9.3 and Tailwind 4.3.3 app on Node 24.21.0.
   - **Styling:** Violet Ledger tokens in `tokens.css`, mapped through `@theme inline`, with Tailwind's default palette removed. Plus Jakarta Sans and JetBrains Mono are self-hosted, and a pre-paint theme script feeds a shared theme store.
   - **Data layer:** API types generated from `contract/openapi.json`. Money helpers keep decimal strings and compare in BigInt sen, with display truncated to whole sen. One openapi-fetch client adds the 5s timeout in middleware, and `classify()` implements SCREENS.md 2.2. The TanStack Query client has retries off.
   - **Components:** all DESIGN.md 10 components, built on native elements.
   - **Review page:** a dev-only `/dev/components` page with every component in every state and a theme switch.
   - **Final review:** a fresh reviewer found 0 critical and 4 important issues, all fixed test-first (CC-038). The 13 minor findings are deferred and listed below.
2. **Acceptance:**
   - `npm run build`: pass.
   - `npm run typecheck` (`tsc --noEmit`): pass.
   - `npm test`: 20 files, 224 tests, all pass.
   - Raw hex outside `src/styles/tokens.css`: none. `dark:` in any component: none. `type="number"`: none. `parseFloat(` or `Number(`: none. `src/test/guards.test.ts` runs these searches on every test run. Unary `+` on money cannot be grepped reliably; checked by hand and by the reviewer, and the money module has no numeric conversion.
   - The production bundle contains neither the `/dev/components` route nor the page's text. The build has one JS chunk.
   - Visual check: full-page screenshots of `/dev/components` in light and dark match DESIGN.md. At 375px wide there is no horizontal scroll. The only console error is a missing `favicon.ico`.
3. **Needs review:** CC-037 (spec change request: light `danger-fg` on `danger-bg` is 4.41:1, not the 4.83:1 DESIGN.md states). No deviation candidates: the 5s UI timeout and no-retry rules are implemented as specified.
4. **Open questions:** CC-037. Until it is decided, `tokens.css` keeps the DESIGN.md values and the token test records the pair with a 4.4 floor.
5. **Differs from the brief:**
   - `msw` deferred to Phase C (CC-030).
   - Step 10 split into six commits (CC-034).
   - The inline theme script is JavaScript (CC-033).
   - Review fixes are in extra `phase-b/review` commits (CC-038).
   - Test-level rulings are listed in the plan ledger: the NBSP text query, the ambiguous "Reachable" query, reading `index.html` from the Vitest root, and the table parser for rows with an empty first cell.
6. **Next phase needs:** approval of this checkpoint and a decision on CC-037. Phase C should pick up these deferred review items: match the returned transaction `id` on writes; set `refetchOnReconnect: false` for the read freeze; wrap balance and form rendering in the error boundary; use a cause-neutral default message in `UnknownOutcome`. The Phase C plan is written after approval.

**What to look at on `/dev/components`, in both themes:**
- **Accent colours:**
  - The primary button is violet with white text in light, and lime with near-black text in dark. There is no white text on lime.
  - Lime appears only on small surfaces: primary buttons, the selected segment, the focus ring, links and the tab underline. There are no lime cards or banners.
- **Focus ring:** Tab through the page. Each control shows a 2px ring with a 2px gap, never on mouse click.
- **Status colours:** status badges and alerts each have an icon and a word. Dark success is emerald and dark warning is orange, both clearly different from lime.
- **Amounts and IDs:** `+RM 250.00` and `-RM 250.00` line up in the table. The ID shows `3f2a9c…81be` in JetBrains Mono, and Copy shows a toast.
- **Amount input:**
  - Type `250.5` and tab away: it becomes `250.50`.
  - Type `12,50` and tab away: it stays as typed. The Phase C forms will show the error message.
- **Review dialog:** it opens modally, Escape closes it, and focus returns to Review.
- **Theme toggles:** the header toggle and the Theme row toggle always agree.
- **Disabled buttons:** a disabled button with a reason shows the reason underneath.
- **Banners:** run-lock (info) sits above connection-lost (warning), directly under the header.
- **Narrow screens:** under 640px wide, navigation collapses into the Menu button and the page does not scroll sideways.
- **Reduced motion:** with it turned on in the OS, the skeleton does not pulse and the spinner does not spin.

Deferred minor findings from the review:
- The `IdText` copy-failure message asks the user to select the ID, but the visible text is truncated.
- The `UnknownOutcome` default message names a timeout.
- Writes count any JSON object as `sent`.
- Any `AbortError` is labelled a timeout in debug.
- `AbortSignal.any` needs Safari 17.4 or later.
- `Tabs` sets `aria-controls` on inactive tabs.
- Popovers are not repositioned on scroll.
- `Tooltip` overwrites an existing description and has no Escape dismissal.
- `Button` replaces a caller's `aria-describedby`.
- `DropdownMenu` keys items by label.
- `AccountPicker` options carry only the short ID.
- Money formatting throws inside render on malformed data.
- There is no automated check for unary `+`.
