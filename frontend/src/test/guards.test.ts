// @vitest-environment node
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, posix, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, test } from "vitest";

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
  const allowed = new Set(["app/useWalletQuery.ts", "app/runStatus.tsx", "demo/useDemoQuery.ts"]);
  expect(offenders(/\buseQuery\(/, (path) => allowed.has(path) || path.endsWith(".test.ts") || path.endsWith(".test.tsx"))).toEqual([]);
});

test("MSW is imported only by the mocks and the tests, so app code cannot depend on it", () => {
  const allowed = (path: string) => path.startsWith("mocks/") || path.startsWith("test/") || /\.test\.tsx?$/.test(path);
  expect(offenders(/from ["']msw/, allowed)).toEqual([]);
});

/** A request leaves the app: a client method, raw fetch, a request helper, or a read helper given the client. */
const REQUEST_CALL = /\.(GET|POST|PUT|PATCH|DELETE)\(|\b(fetch|fetchQuery|runRead|runRequest|runCheck)\(|\bread[A-Z]\w*\(\s*(api|client)\b/;
/** Modules that define request helpers, plus the L1 poll that is the freeze itself. */
const REQUEST_DEFINITIONS = new Set(["lib/api.ts", "app/queries.ts", "app/runStatus.tsx", "demo/useDemoQuery.ts", "demo/client.ts"]);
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
  "demo/useLane.ts",
]);

test("direct API calls happen only in modules that check the read freeze (CC-054)", () => {
  const exempt = (path: string) =>
    REQUEST_DEFINITIONS.has(path) || FREEZE_CHECKED.has(path) || path.startsWith("mocks/") || path.startsWith("test/") || /\.test\.tsx?$/.test(path);
  expect(offenders(REQUEST_CALL, exempt)).toEqual([]);
});

const FREEZE_GATE = /\buse(Frozen|FreezeReason|WalletQuery)\(/;

/** The console's files named above (package B2). They may be absent until the console lands (check d below). */
const DEMO_QUERY = "demo/useDemoQuery.ts";
const DEMO_CLIENT = "demo/client.ts";
const DEMO_PAGE = "pages/DemoPage.tsx";
const LISTED_DEMO_FILES = [DEMO_QUERY, DEMO_CLIENT, "demo/useLane.ts"];
const exists = (path: string) => existsSync(join(srcDir, path));
const demoLanded = exists(DEMO_PAGE);
/** Only a listed demo file, and only while DemoPage.tsx is absent, may be missing. */
const pendingDemoFile = (path: string) => !demoLanded && LISTED_DEMO_FILES.includes(path) && !exists(path);

test("every module on the freeze-checked list uses a freeze gate (CC-054)", () => {
  const ungated = [...FREEZE_CHECKED].filter((path) => !pendingDemoFile(path) && !FREEZE_GATE.test(readFileSync(join(srcDir, path), "utf8")));
  expect(ungated).toEqual([]);
});

/** X1 and X2: the only requests besides L1 that the read freeze lets through (SCREENS.md 1.5, 1.6). */
const FREEZE_EXEMPT_ROUTES: readonly string[] = ["/api/demo/status", "/api/demo/live"];

/** App source for checks b and c: no tests, test helpers, mocks or generated types. */
const appSources = (): { path: string; text: string }[] =>
  sourceFiles
    .map((file) => relative(srcDir, file).split(sep).join("/"))
    .filter((path) => !/\.test\./.test(path) && !path.startsWith("test/") && !path.startsWith("mocks/") && !path.endsWith(".d.ts"))
    .map((path) => ({ path, text: readFileSync(join(srcDir, path), "utf8") }));

/** Import or re-export statements, with any `type` keyword, the specifier list and the module path. */
const IMPORT_STATEMENT = /\b(?:import|export)\s+(type\s+)?([^;]*?)\s*from\s*["']([^"']+)["']|\bimport\s*["']([^"']+)["']/g;

/** True when a module has a value import (or re-export) of demo/client. `import type` and all-type specifier lists do not count. */
const importsDemoClientValue = (path: string, text: string): boolean =>
  [...text.matchAll(IMPORT_STATEMENT)].some((match) => {
    const spec = match[3] ?? match[4] ?? "";
    if (!spec.startsWith(".")) return false;
    const target = posix.normalize(posix.join(posix.dirname(path), spec)).replace(/\.tsx?$/, "");
    if (target !== "demo/client" || match[1]) return false;
    const named = /^\{([\s\S]*)\}$/.exec((match[2] ?? "").trim());
    const parts = named ? (named[1] ?? "").split(",").map((part) => part.trim()).filter(Boolean) : [];
    return !(named !== null && parts.length > 0 && parts.every((part) => part.startsWith("type ")));
  });

describe("X1 and X2 are the only demo requests exempt from the read freeze (SCREENS.md 1.5, 1.6)", () => {
  test("a. useDemoQuery.ts requests only X1 and X2, and requests both", () => {
    if (!exists(DEMO_QUERY)) return; // check d decides whether a missing file is allowed
    const lines = readFileSync(join(srcDir, DEMO_QUERY), "utf8").split("\n");
    const callLines = lines.filter((line) => REQUEST_CALL.test(line));
    expect(callLines.filter((line) => !FREEZE_EXEMPT_ROUTES.some((route) => line.includes(route)))).toEqual([]);
    const paths = lines.flatMap((line) => [...line.matchAll(/\/(?:api|ghosts)\/[\w\-/{}.:]*/g)].map((match) => match[0]));
    expect(paths.filter((found) => !FREEZE_EXEMPT_ROUTES.includes(found))).toEqual([]);
    expect(FREEZE_EXEMPT_ROUTES.filter((route) => !callLines.some((line) => line.includes(route)))).toEqual([]);
  });

  test("b. no other app module names X1 or X2", () => {
    const named = appSources().filter(({ path, text }) => path !== DEMO_QUERY && FREEZE_EXEMPT_ROUTES.some((route) => text.includes(route)));
    expect(named.map(({ path }) => path)).toEqual([]);
  });

  test("c. every module with a value import of demo/client uses a freeze gate, so X3 to X7 stay frozen", () => {
    const ungated = appSources().filter(({ path, text }) => path !== DEMO_QUERY && importsDemoClientValue(path, text) && !FREEZE_GATE.test(text));
    expect(ungated.map(({ path }) => path)).toEqual([]);
  });

  test("d. once pages/DemoPage.tsx exists, every listed demo file exists", () => {
    const missing = LISTED_DEMO_FILES.filter((path) => !exists(path));
    expect(demoLanded ? missing : []).toEqual([]);
  });
});
