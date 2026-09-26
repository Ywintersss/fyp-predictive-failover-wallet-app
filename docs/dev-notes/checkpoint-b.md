# Implementation notes: Phase B (frontend foundation)

Entries CC-030 onward and the Checkpoint B report. Moved verbatim from `IMPLEMENTATION_NOTES.md`.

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

### CC-039 · Decision · Phase B · 2026-09-26
- **What:** CC-037 approved and applied. New primitive `red-700` `#b91c1c` is used for light `danger-fg` only; `danger-fill` stays `red-600`. DESIGN.md 3.1 lists `red-700`, and DESIGN.md 3.2 now gives light danger as 5.91:1 on its tint and light warning as 4.84:1 (5.02 was measured on white; it still passes). `tokens.test.ts` drops the 4.4 floor. It now reads the four status rows of DESIGN.md 3.2, measures each `*-fg` on its own `*-bg` in both themes, and requires both 4.5:1 and the printed figure to two decimals.
- **Why:** User decision at Checkpoint B. Checking the printed figure means the table cannot drift from the real values again. Measured: success 4.76 / 7.98, warning 4.84 / 7.34, danger 5.91 / 6.21, info 6.16 / 6.64.
- **Alternatives:** None; the user chose the CC-037 proposal.
- **Affects:** `frontend/DESIGN.md` 3.1 and 3.2, `frontend/src/styles/tokens.css`, `frontend/src/styles/tokens.test.ts`. Supersedes CC-037.
- **Needs review:** No

### CC-040 · Decision · Phase B · 2026-09-26
- **What:** Phase C picks up four deferred review items. (1) On T1 and T2, a 200 or 201 counts as `sent` only when the returned transaction `id` matches the one sent; otherwise the outcome is `unknown`. (2) `refetchOnReconnect: false` on the query client, for the read freeze. (3) Balance and form rendering are wrapped in the error boundary. (4) `UnknownOutcome` uses a cause-neutral default message. The other deferred minors from the Checkpoint B report stay deferred.
- **Why:** User decision at Checkpoint B.
- **Alternatives:** Fix all deferred minors in Phase C (not chosen).
- **Affects:** The Phase C plan. Item (1) is on the write path, so it is flagged as a deviation candidate: it changes only how a response is classified, not what is sent, when, or how often.
- **Needs review:** No

### Checkpoint B addendum · 2026-09-26
Review decisions applied:
- CC-037 approved and applied (CC-039).
- Four deferred review items scheduled for Phase C (CC-040). The other deferred minors stay deferred.

Acceptance rerun: `npm test` 226 passed (20 files), `npm run typecheck` clean, `npm run build` succeeds. A deliberate change of the printed light danger figure to 5.90 fails the new token test, and restoring it passes. Tagged `checkpoint-b` on main.
