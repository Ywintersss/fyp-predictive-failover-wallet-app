# Violet Ledger

Status: agreed 26 September 2026. Changes go through a spec change request (see `docs/CC_KICKOFF.md`, Section 9).

Violet Ledger is the design system for the sample wallet UI in the FYP. The wallet drives a fund-transfer workload and shows what a user sees while the database fails over. It is not a product. The system is small and plain on purpose, and polish waits until the core research work is done.

This file is for people and for coding agents. It explains how to use the tokens and components and why they look the way they do. It does not own the token values. Screen behaviour lives in `SCREENS.md`.

---

## 1. Source of truth

1. `src/styles/tokens.css` holds every token value. When this file and `tokens.css` disagree, `tokens.css` is right.
2. The token tables below mirror `tokens.css`. They are here for the contrast audit and so you can read the system without opening CSS.
3. To change a value, edit `tokens.css`, re-check contrast, then update the matching table here in the same commit.
4. The first version of `tokens.css` is written from these tables. After that, rule 1 applies.

---

## 2. Token tiers

| Tier | Example | Used by |
|---|---|---|
| Primitive | `--vl-violet-600: #7624f4` | Semantic tokens only |
| Semantic | `--vl-accent: var(--vl-violet-600)` | Components, through Tailwind utilities |
| Component | `--vl-control-h-md: 44px` | A single component |

Rules:

1. Components use semantic tokens (through Tailwind utilities such as `bg-surface` and `text-fg`) or component tokens. They never use primitives or raw hex.
2. Dark mode swaps semantic tokens and nothing else. Primitives and component tokens have no dark variant.
3. A raw hex value outside `tokens.css` is a defect, even if it matches a token.
4. Components never use Tailwind `dark:` variants. The semantic token already changes with the theme.

---

## 3. Colour

### 3.1 Primitives (mirrors tokens.css)

| Primitive | Value | Primitive | Value |
|---|---|---|---|
| `gray-0` | `#ffffff` | `violet-50` | `#f3ecff` |
| `gray-25` | `#fcfcfe` | `violet-600` | `#7624f4` |
| `gray-50` | `#f4f5f7` | `violet-700` | `#6519d6` |
| `gray-100` | `#f2f3f5` | `lime-300` | `#d4ff33` |
| `gray-200` | `#e5e7eb` | `lime-400` | `#c8ff00` |
| `gray-400` | `#9aa1ab` | `lime-500` | `#b4e600` |
| `gray-450` | `#868d98` | `lime-950` | `#1c2308` |
| `gray-500` | `#6b7280` | `green-50` | `#ecfdf3` |
| `gray-600` | `#5f6670` | `green-700` | `#15803d` |
| `gray-800` | `#262a31` | `emerald-400` | `#34d399` |
| `gray-850` | `#1a1d23` | `emerald-950` | `#0d2a20` |
| `gray-900` | `#121419` | `amber-50` | `#fffbeb` |
| `gray-950` | `#0a0b0f` | `amber-700` | `#b45309` |
| `gray-990` | `#03080a` | `orange-400` | `#fb923c` |
| `blue-50` | `#eff6ff` | `orange-950` | `#2d1a0c` |
| `blue-700` | `#1d4ed8` | `red-50` | `#fef2f2` |
| `blue-400` | `#60a5fa` | `red-600` | `#dc2626` |
| `blue-950` | `#0f1d33` | `red-700` | `#b91c1c` |
| | | `red-400` | `#f87171` |
| | | `red-950` | `#2d1414` |

### 3.2 Semantic tokens (mirrors tokens.css)

Contrast is measured against the canvas or surface the token sits on. Status pairs are measured as foreground on their own tint.

| Token | Light | Dark | Contrast L / D |
|---|---|---|---|
| `bg-canvas` | `#fcfcfe` | `#0a0b0f` | n/a |
| `bg-surface` | `#ffffff` | `#121419` | n/a |
| `bg-muted` | `#f4f5f7` | `#1a1d23` | n/a |
| `fg` | `#03080a` | `#f2f3f5` | 19.65 / 17.72 |
| `fg-muted` | `#5f6670` | `#9aa1ab` | 5.66 / 7.07 |
| `border` (decorative) | `#e5e7eb` | `#262a31` | n/a |
| `border-input` | `#868d98` | `#6b7280` | 3.35 / 3.81 |
| `accent` / `on-accent` | `#7624f4` / `#ffffff` | `#c8ff00` / `#0a0b0f` | 6.31 / 16.63 |
| `accent-hover` | `#6519d6` | `#d4ff33` | 7.88 / 17.00 |
| `accent-pressed` | `#6519d6` | `#b4e600` | 7.88 / 13.36 |
| `accent-text`, `focus-ring` | `#7624f4` | `#c8ff00` | 6.16 / 15.58 |
| `accent-subtle` | `#f3ecff` | `#1c2308` | accent text on it 5.48 / 13.73 |
| `success-fg` / `success-bg` | `#15803d` / `#ecfdf3` | `#34d399` / `#0d2a20` | 4.76 / 7.98 |
| `warning-fg` / `warning-bg` | `#b45309` / `#fffbeb` | `#fb923c` / `#2d1a0c` | 4.84 / 7.34 |
| `danger-fg` / `danger-bg` | `#b91c1c` / `#fef2f2` | `#f87171` / `#2d1414` | 5.91 / 6.21 |
| `danger-fill` / `on-danger` | `#dc2626` / `#ffffff` | `#f87171` / `#0a0b0f` | 4.83 / 7.11 |
| `info-fg` / `info-bg` | `#1d4ed8` / `#eff6ff` | `#60a5fa` / `#0f1d33` | 6.16 / 6.64 |

Targets: 4.5:1 for text, 3:1 for input borders, the focus ring and icons that carry meaning.

### 3.3 Notes

1. `border` is decorative. It separates cards from the canvas and does not meet 3:1. An input's edge always uses `border-input`.
2. Dark success is emerald and dark warning is orange. Lime sits at a hue of about 73°. Plain green and yellow sit close to it, so a success or warning badge could be mistaken for the accent.
3. Warning is orange in both themes, so it reads as one colour across themes.
4. Earlier drafts had `secondary` and `tertiary` text tokens. They merged into `fg` and `fg-muted`.
5. The original `#22c55e` success and `#ef4444` error failed contrast on white (2.28:1 and 3.76:1). Do not bring them back.

---

## 4. Why lime in dark mode

Light mode uses violet. It reads as calm and trustworthy, which suits a money screen.

Violet does not survive the dark canvas. Violet text on `#0a0b0f` measures 3.12:1, below the 4.5:1 text minimum. Lightening violet until it passes turns it pastel and it stops looking like an accent. Lime measures 15.58:1 on the same canvas and still has energy at small sizes, so dark mode has its own identity instead of a washed-out copy of light mode.

Lime has strict limits:

1. Text on lime is always `on-accent` (near black). White on lime is 1.18:1.
2. Lime appears only on small surfaces: the primary button, the focus ring, links, small emphasis. It never fills cards, banners or large panels, because it glares.
3. Violet never appears in dark mode.
4. In dark mode, hover lightens (`#d4ff33`) and pressed darkens (`#b4e600`). On a dark canvas, lighter reads as raised.

---

## 5. Typography

### 5.1 Fonts

| Face | Use | Package |
|---|---|---|
| Plus Jakarta Sans (variable, weights 200 to 800) | All text, including balances and amounts | `@fontsource-variable/plus-jakarta-sans` |
| JetBrains Mono (variable) | Account and transaction IDs only | `@fontsource-variable/jetbrains-mono` |

Both are self-hosted. There is no Google Fonts request. The variable build is required because body text uses weight 450, which a static font file does not have.

### 5.2 Type scale (mirrors tokens.css)

| Style | Size / line height (px) | Weight | Notes |
|---|---|---|---|
| `metric-lg` | 32 / 38 | 700 | -0.02em, tabular numerals |
| `metric-md` | 24 / 28 | 700 | -0.015em, tabular numerals |
| `headline-md` | 30 / 36 | 500 | |
| `headline-sm` | 22 / 28 | 500 | |
| `body-lg` | 18 / 28 | 450 | |
| `body-md` | 16 / 24 | 450 | Default body |
| `body-sm` | 14 / 20 | 450 | |
| `label-lg` | 16 / 24 | 500 | |
| `label-md` | 14 / 20 | 500 | |
| `label-sm` | 12 / 16 | 500 | 0.02em |
| `mono-sm` | 13 / 20 | 400 | JetBrains Mono, IDs only |

In Tailwind 4, each style is a `--text-*` theme variable with its `--line-height`, `--font-weight` and `--letter-spacing` sub-properties, so `text-metric-lg` applies all four at once.

### 5.3 Rules

1. Every amount and balance uses tabular numerals (`tabular-nums`). Columns of money must line up digit for digit.
2. Sentence case everywhere: buttons, headings, labels, tabs.
3. Mono is for IDs. Amounts stay in Jakarta.
4. There is no display size above 32px. The 56px and 41px styles from earlier drafts were dropped.

---

## 6. Spacing, radius and sizing (mirrors tokens.css)

| Group | Values |
|---|---|
| Spacing | `xs` 6, `sm` 12, `md` 16, `lg` 32, `xl` 48 |
| Radius | `none` 0, `sm` 4, `md` 6 (controls), `lg` 8 (cards), `xl` 12, `full` 9999 (chips, avatars, switch) |
| Control height | `md` 44, `sm` 36 |
| Control padding | 0 12 |
| Card | `bg-surface`, 1px `border`, radius `lg`, padding `md` |

Spacing is exposed as named theme keys so `p-md` and `gap-lg` work. Confirm the `--spacing-*` namespace behaviour against the Tailwind 4.3 docs during setup, since Tailwind also uses `--spacing` as its base unit.

Touch targets are at least 44px tall. The `sm` control size is for dense tables and toolbars on desktop only.

---

## 7. Visual rules

1. No shadows, gradients or glass effects in either theme.
2. Dark mode separates layers by surface steps: canvas, then surface, then muted.
3. The accent marks the primary action and small emphasis. Each view has at most one primary button.
4. Status is always an icon plus a word. Colour alone never carries meaning.
5. The focus ring is 2px `focus-ring` with a 2px offset, shown on `:focus-visible` only.
6. Amounts are signed: `+RM 250.00` for money in, `-RM 250.00` for money out. The sign carries the meaning, colour only supports it.

---

## 8. Motion

1. Transitions are short (120 to 200ms) and limited to colour, opacity and small transforms.
2. Under `prefers-reduced-motion: reduce`, transitions drop to 0ms and skeletons stop shimmering and show a flat `bg-muted` block.
3. Nothing animates a balance counting up. The number that shows is the number.

---

## 9. Copy tone

| Do | Don't |
|---|---|
| Transfer sent | Transfer successfully sent! |
| Not enough money in this account. Lower the amount or top up first. | Error: insufficient funds. |
| Status unknown. The request timed out, so money may or may not have moved. Check status before sending again. | Something went wrong. Please try again. |
| No transactions yet | Oops, nothing here! |

Rules:

1. Errors say what happened, then what to do next.
2. No "please", no exclamation marks, no "successfully".
3. Say "No money moved" whenever that is known for certain. It is the sentence users care about most.
4. Use "RM" for currency in the UI, never "MYR", except in the currency field of the open-account form.

---

## 10. Components

Components are hand-rolled on top of native elements. Native first: `<select>`, `<dialog>` with `showModal()`, `<details>`, the `popover` attribute, real checkboxes and radios with custom styling. Write custom behaviour only where no native element exists (tabs, segmented control, toast).

### 10.1 Actions

| Component | Rules |
|---|---|
| Button | Variants: primary (`bg-accent text-on-accent`), secondary (`bg-surface`, `border-input` edge, `text-fg`), ghost (no fill, `bg-muted` on hover), danger (`bg-danger-fill text-on-danger`), link (`text-accent-text`, underlined). Sizes `sm` and `md`. States: default, hover, pressed, focus, loading, disabled |
| Loading state | Keeps its width, shows a spinner before the label, sets `aria-busy="true"`, ignores further clicks |
| Disabled state | Uses the `disabled` attribute. If a reason exists (run lock, read freeze), a short line under the button says why. Disabled with no explanation is a mistake |
| Icon button | Requires `aria-label`. Minimum 44 by 44 |
| Theme toggle | Three choices: System, Light, Dark (see Section 11) |

### 10.2 Forms

| Component | Rules |
|---|---|
| Field wrapper | Label above, helper text below, error text replaces helper. Error linked with `aria-describedby`, input gets `aria-invalid="true"` |
| Text input | Height 44, radius `md`, 1px `border-input` edge, `bg-surface` fill |
| Amount input | `type="text"` with `inputmode="decimal"`, never `type="number"`. "RM" prefix is visual and not part of the value. Right-aligned, tabular numerals. At most 2 decimals, formatted to 2 decimals on blur. Shows a max hint where a cap applies. The value stays a string |
| Select | Native `<select>`, styled edge and chevron only |
| Account picker | Native `<select>`. Each option shows owner name and a shortened ID |
| Checkbox, radio, switch | Native inputs with custom styling. Switch is a checkbox with `role="switch"` |
| Segmented control | Radio group styled as a row of buttons. Arrow keys move the selection |

### 10.3 Data display

| Component | Rules |
|---|---|
| Card | Section 6 card spec |
| Balance card | Label "Balance", value in `metric-lg`, "As of" timestamp in `body-sm fg-muted` |
| Data table | Real `<table>`. Row hover `bg-muted`. Has empty, loading (skeleton rows) and error states. Pagination sits below |
| Status badge | Radius `full`, tint background, icon plus word. Sent and Received use `fg` with a direction icon. Failed uses danger. Unknown uses warning. Top-up uses info |
| ID text | JetBrains Mono `mono-sm`. Middle truncation (`3f2a9c…81be`). Full ID in `title` and in the accessible name. Copy button next to it |
| Amount text | Signed, tabular, formatted with `Intl.NumberFormat("en-MY", { style: "currency", currency: "MYR" })` from the decimal string |
| Description list | `<dl>` with label and value rows, for receipts and account details |
| Avatar | Initials on `accent-subtle`, text in `accent-text`, radius `full` |
| Timestamp | `<time datetime>` in local time. UTC value in a tooltip |

### 10.4 Disclosure

| Component | Rules |
|---|---|
| Accordion | Native `<details>` and `<summary>` |
| Tabs | `role="tablist"`, arrow keys move between tabs, one panel visible |
| Dialog | Native `<dialog>` opened with `showModal()`. Escape closes. Focus returns to the trigger. One dialog at a time, never nested |
| Dropdown menu | `popover` attribute on the menu, button as the invoker |
| Tooltip | Supplementary only. Never the only place important information lives |
| Popover | `popover` attribute |

### 10.5 Feedback

| Component | Rules |
|---|---|
| Inline alert | Variants info, success, warning, danger. Tint background, icon plus heading plus body. Uses `role="alert"` only for errors that appear after an action |
| Toast | For confirmations that need no action ("Account ID copied"). `aria-live="polite"`. Never used for errors |
| Spinner | Inside buttons and small inline areas only |
| Skeleton | `bg-muted` blocks sized like the content they stand in for |
| Empty state | One line saying what is missing, one action if there is an obvious next step |
| Service health panel | One row per service: name, reachability (icon plus word), database role, last checked time |

### 10.6 Layout

| Component | Rules |
|---|---|
| App shell | Header with app name, main navigation, active account picker, notification bell, theme toggle. Banners sit directly under the header |
| Page header | `headline-sm` title, optional one-line description, optional single primary action |
| Pagination | Previous and Next only. No page numbers (history uses cursor pagination) |
| Divider | 1px `border` |

### 10.7 Failover states

| Component | Rules |
|---|---|
| Unknown-outcome state | Warning alert. Heading "Status unknown". Primary action "Check status". Never offers "Send again" until a check has run |
| Run-lock banner | Info banner. "An experiment run is in progress. Sending and live updates are paused until it ends at {time}." |
| Connection-lost banner | Warning banner. "Can't reach the wallet service. Showing the last data received." Clears on the next successful response |
| Error boundary page | Full page. "This page stopped working." Actions: Reload, Go to home. In dev mode it also shows the error and stack |
| Demo-run banner | Info banner. "A demo run is in progress. Transfers may fail or time out while the fault is on." Link "Open the demo console" to `/demo`. Not shown on `/demo` |

### 10.8 Demo console

| Component | Rules |
|---|---|
| Secret field | For the demo key. `type="password"`, `autocomplete="off"`, `spellcheck="false"`. An icon button "Show key" toggles visibility with `aria-pressed`. Once accepted, a success line with icon: "Key accepted". Never filled from a URL. The value never reaches the debug block or the console |
| Phase step list | `<ol>`, one `<li>` per step, `aria-current="step"` on the current one. Each step: a state with icon plus word ("Done", "Now", "Next"), the label in `label-md`, the line under it in `body-sm fg-muted`, and for the current step the time it has run (`1:42`, tabular numerals). The current step has a 2px `accent` left edge, one of lime's allowed small surfaces. A row of six at 960px and wider, a vertical list below that |
| Live chart | Inline SVG, no chart library. Width follows the card; height 240px, 200px under 640px. Section 10.8.1 has the details |
| Report table | The Data table component with a header column. Each evaluation figure carries its statistic and n in `body-sm fg-muted` under the value. Live estimates are labelled "live estimate" in the column header, never only by position |
| Phase chip | Status badge. `idle` "No run" (`bg-muted`, `fg`); `preparing` "Preparing", `warming_up` "Warming up", `reporting` "Reporting", `resetting` "Resetting" (info); `fault_armed` "Ready for fault" (`accent-subtle`, `accent-text`); `observing` "Fault on" (warning); `blocked` "Blocked" (danger) |
| Run outcome chip | `failover` "Failover" (info); `false_failover` "False failover" (warning); `no_failover` "No failover" (`bg-muted`, `fg`). Colour does not say whether the outcome was right: a failover is right for slow then crash and wrong for slow, then recovers |
| End reason chip | `completed` "Completed" (success); `aborted` "Aborted" (warning); `gate_failed` "Gate failed" (warning); `error` "Error" (danger) |
| Request outcome chip | `ack` "Acknowledged" (success); `rejected` "Rejected" (`bg-muted`, `fg`); `timeout` "Timed out" (warning); `conn_error` "No connection" (warning); `server_error` "Server error" (danger). As in the outcome model, no response means unknown, so it is warning, not danger |
| Lane attempts | Reuse the Status badge kinds: Sent, Failed, Unknown, Not sent |

The demo console uses the danger button for Inject fault and for "Abort run" in the dialog. Start is the page's one primary button (Section 7, rule 3).

#### 10.8.1 Live chart

1. **Axes.** x is seconds from injection, -60 to +90, ticks every 15 s (every 30 s under 640px), titled "Seconds from fault (0 = fault reached the primary)". y is transfers per second, from 0 to the larger of 40 and the data's maximum rounded up to 10, ticks every 10. Axis lines and ticks use `border-input` (they carry meaning, 3:1). Grid lines use `border`. Tick labels are `label-sm fg-muted` with tabular numerals.
2. **Series.** Each differs by line style or fill pattern as well as colour:

   | Series | Mark | Token |
   |---|---|---|
   | This run, ok | Solid 2px line | `stroke-accent` |
   | This run, failed | Solid bar per second, 1px gap | `fill-danger-fill` |
   | Recorded run, ok | Dashed 2px line (6 4) | `stroke-fg-muted` |
   | Recorded run, failed | Outlined bar with a 1px diagonal hatch | `stroke-fg-muted` |

3. **Measured window.** A `bg-muted` band from 0 to +83.041 s, labelled "Measured window, 83 s" at the top. Drawn only once the injection is known.
4. **Now.** A 1px `fg` vertical line labelled "Now" while a run is between `warming_up` and `reporting`.
5. **Milestones.** A full-height 1px vertical line per milestone, solid `stroke-fg` for this run and dashed `stroke-fg-muted` for the recorded run, with a short label above in `label-sm` ("Promoted", "Acted", "Frozen"). Labels stack in up to three rows; past that a numbered dot stands in, matched to the milestone list on the page. Each marker has a `<title>`.
6. **Legend.** HTML above the SVG, one entry per series, each with a swatch drawn in its own line style or pattern and a word.
7. **Accessibility.** The SVG has `role="img"` and an `aria-label` that names both runs and the current phase. The sentence and the "Show the numbers" table on the page (SCREENS 4.10) carry the data.
8. **Motion.** None. Each update replaces the paths.
9. **Common mistakes for this component.** Plotting X2's `t_s` (seconds since load start) as seconds from injection. Using `var(--vl-...)` primitives or hex in SVG attributes instead of the utilities. Telling ok from failed by colour alone.

---

## 11. Theming

1. Semantic tokens are CSS variables under `:root` (light) and `[data-theme="dark"]` (dark).
2. They reach Tailwind through `@theme inline`, which produces utilities such as `bg-surface`, `text-fg`, `text-fg-muted` and `border-border-input`.
3. The user picks System, Light or Dark. The choice is saved in `localStorage` under `vl-theme`. System follows `prefers-color-scheme` and updates live when the OS setting changes.
4. A small inline script in the `<head>` of `index.html` sets `data-theme` before the first paint. Without it, dark-mode users see a white flash on every load.
5. Each theme sets the CSS `color-scheme` property (`light` or `dark`). Native controls such as `<select>`, `<dialog>`, scrollbars and date inputs depend on it to match the theme.
6. Reading `localStorage` is wrapped in `try`/`catch`. If it fails, the app falls back to System.

Structure of `tokens.css` (values abbreviated):

```css
:root {
  color-scheme: light;
  --vl-violet-600: #7624f4;
  /* ...all primitives... */
  --vl-bg-canvas: var(--vl-gray-25);
  --vl-accent: var(--vl-violet-600);
  /* ...all light semantic tokens... */
  --vl-control-h-md: 44px;
  /* ...component tokens... */
}

[data-theme="dark"] {
  color-scheme: dark;
  --vl-bg-canvas: var(--vl-gray-950);
  --vl-accent: var(--vl-lime-400);
  /* ...dark semantic tokens only... */
}
```

Mapping in the Tailwind entry stylesheet:

```css
@import "tailwindcss";
@import "./tokens.css";

@theme inline {
  --color-canvas: var(--vl-bg-canvas);
  --color-surface: var(--vl-bg-surface);
  --color-muted: var(--vl-bg-muted);
  --color-fg: var(--vl-fg);
  --color-fg-muted: var(--vl-fg-muted);
  --color-accent: var(--vl-accent);
  --color-on-accent: var(--vl-on-accent);
  /* ...one line per semantic colour... */
}
```

---

## 12. Accessibility checklist

1. Every interactive element is reachable and usable by keyboard, in a sensible order.
2. Focus is always visible on `:focus-visible`.
3. Every input has a visible label. Placeholders are examples, not labels.
4. Icon-only buttons have `aria-label`.
5. Status and errors use icon plus word, never colour alone.
6. Async results announce through a live region: toasts politely, action errors as alerts.
7. Dialogs trap focus (native `showModal()` does this) and return it on close.
8. Pages have one `<h1>`, and heading levels do not skip.
9. Reduced motion is honoured (Section 8).
10. Text passes 4.5:1 and meaningful non-text passes 3:1 in both themes (Section 3.2).

---

## 13. Common mistakes

1. **Copying hex from this file into a component.** Use the utility. The table here is a mirror.
2. **Adding `dark:` variants.** The token already switches. A `dark:` class means a token is missing.
3. **`type="number"` for money.** It accepts `1e3`, changes value on scroll and drops trailing zeros.
4. **Converting money to a JavaScript number.** `0.1 + 0.2` is `0.30000000000000004`. Keep strings and compare in integer sen with `BigInt`.
5. **Lime on a large surface or white text on lime.** Both are rejected in Section 4.
6. **Colour-only status.** A red amount with no sign or word fails for colour-blind users and in greyscale screenshots in the report.
7. **Using `border` for input edges.** It is decorative and fails 3:1.
8. **Theme flash on load.** Caused by setting the theme inside React instead of the inline head script.
9. **Nested dialogs.** The review step is a dialog, so anything after it happens on the page, not in a second dialog.
10. **Treating a failed demo poll as idle.** On `/demo` a failed X1 keeps the last state and says contact was lost. Showing "No run" while a fault is on would invite a second Start.
11. **Calling a live estimate a result.** Live figures on `/demo` are labelled "live estimate". Only the results pack's figures, each with its statistic and n, are results.

---

## 14. Deferred

These wait until the core research items are done:

1. Screen reader testing beyond the checklist in Section 12.
2. Visual regression tests.
3. A documented component gallery such as Storybook. A plain dev-only page for reviewing components is allowed and is not this item.
4. Currency swap and cross-border display.
