// @vitest-environment node
import { readdirSync, readFileSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "vitest";

const srcDir = fileURLToPath(new URL("..", import.meta.url));
const self = fileURLToPath(import.meta.url);

const sourceFiles = readdirSync(srcDir, { recursive: true, encoding: "utf8" })
  .filter((file) => /\.(ts|tsx|css)$/.test(file))
  .map((file) => join(srcDir, file))
  .filter((file) => file !== self);

const offenders = (pattern: RegExp, skip: (path: string) => boolean = () => false): string[] =>
  sourceFiles.flatMap((file) => {
    const path = relative(srcDir, file).split(sep).join("/");
    if (skip(path)) return [];
    return readFileSync(file, "utf8")
      .split("\n")
      .flatMap((line, index) => (pattern.test(line) ? [`${path}:${index + 1}: ${line.trim()}`] : []));
  });

test("no raw hex colour outside tokens.css", () => {
  expect(offenders(/#[0-9a-fA-F]{3,8}\b/, (path) => path === "styles/tokens.css")).toEqual([]);
});

test("no Tailwind dark: variants", () => {
  expect(offenders(/(^|[\s"'`])dark:[a-z]/)).toEqual([]);
});

test('no type="number"', () => {
  expect(offenders(/type\s*[=:]\s*\{?\s*["']number["']/)).toEqual([]);
});

test("no parseFloat( or Number(", () => {
  expect(offenders(/\b(parseFloat|Number)\(/)).toEqual([]);
});

test("no size utilities that collide with named spacing keys (CC-032)", () => {
  expect(offenders(/(^|[\s"'`])(max-w|min-w|w|h|size|max-h|min-h)-(xs|sm|md|lg|xl)\b/)).toEqual([]);
});

test("every package.json version is an exact pin", () => {
  const pkg = JSON.parse(readFileSync(join(srcDir, "..", "package.json"), "utf8")) as {
    dependencies?: Record<string, string>;
    devDependencies?: Record<string, string>;
  };
  const versions = { ...pkg.dependencies, ...pkg.devDependencies };
  const loose = Object.entries(versions).filter(([, version]) => !/^\d+\.\d+\.\d+$/.test(version));
  expect(loose).toEqual([]);
});

test("reads go through useWalletQuery so the read freeze cannot be skipped (CC-044)", () => {
  const allowed = new Set(["app/useWalletQuery.ts", "app/runStatus.tsx"]);
  expect(offenders(/\buseQuery\(/, (path) => allowed.has(path) || path.endsWith(".test.ts") || path.endsWith(".test.tsx"))).toEqual([]);
});

test("MSW is imported only by the mocks and the tests, so app code cannot depend on it", () => {
  const allowed = (path: string) => path.startsWith("mocks/") || path.startsWith("test/") || /\.test\.tsx?$/.test(path);
  expect(offenders(/from ["']msw/, allowed)).toEqual([]);
});

/** A request leaves the app: a client method, raw fetch, a request helper, or a read helper given the client. */
const REQUEST_CALL = /\.(GET|POST|PUT|PATCH|DELETE)\(|\b(fetch|fetchQuery|runRead|runRequest|runCheck)\(|\bread[A-Z]\w*\(\s*(api|client)\b/;
/** Modules that define request helpers, plus the L1 poll that is the freeze itself. */
const REQUEST_DEFINITIONS = new Set(["lib/api.ts", "app/queries.ts", "app/runStatus.tsx"]);
/** Modules reviewed to check the freeze before every request they make (CC-044, CC-054). */
const FREEZE_CHECKED = new Set([
  "app/AccountSwitcher.tsx",
  "app/activeAccount.tsx",
  "app/balances.tsx",
  "app/NotificationBell.tsx",
  "app/RecipientField.tsx",
  "app/SessionAttempts.tsx",
  "outcome/useMoneyRequest.ts",
  "pages/ActivityPage.tsx",
  "pages/HomePage.tsx",
  "pages/NotificationsPage.tsx",
  "pages/OpenAccountPage.tsx",
  "pages/ReceiptPage.tsx",
  "pages/SendPage.tsx",
  "pages/StatusPage.tsx",
  "pages/TopUpPage.tsx",
]);

test("direct API calls happen only in modules that check the read freeze (CC-054)", () => {
  const exempt = (path: string) =>
    REQUEST_DEFINITIONS.has(path) || FREEZE_CHECKED.has(path) || path.startsWith("mocks/") || path.startsWith("test/") || /\.test\.tsx?$/.test(path);
  expect(offenders(REQUEST_CALL, exempt)).toEqual([]);
});

test("every module on the freeze-checked list uses a freeze gate (CC-054)", () => {
  const ungated = [...FREEZE_CHECKED].filter((path) => !/\buse(Frozen|FreezeReason|WalletQuery)\(/.test(readFileSync(join(srcDir, path), "utf8")));
  expect(ungated).toEqual([]);
});
