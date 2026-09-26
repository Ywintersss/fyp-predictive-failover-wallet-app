// @vitest-environment node
import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";

const tokensCss = readFileSync(new URL("./tokens.css", import.meta.url), "utf8");
const designMd = readFileSync(new URL("../../DESIGN.md", import.meta.url), "utf8");

type Theme = "light" | "dark";

const readBlock = (selector: string): Map<string, string> => {
  const start = tokensCss.indexOf(`${selector} {`);
  if (start < 0) throw new Error(`tokens.css has no "${selector}" block`);
  const body = tokensCss.slice(start, tokensCss.indexOf("}", start));
  const vars = new Map<string, string>();
  for (const match of body.matchAll(/(--vl-[a-z0-9-]+)\s*:\s*([^;]+);/g)) {
    vars.set(match[1] ?? "", (match[2] ?? "").trim());
  }
  return vars;
};

const rootVars = readBlock(":root");
const darkVars = readBlock('[data-theme="dark"]');

const resolve = (name: string, theme: Theme): string => {
  const lookup = (key: string) => (theme === "dark" ? darkVars.get(key) : undefined) ?? rootVars.get(key);
  let value = lookup(name);
  const seen = new Set<string>();
  while (value?.startsWith("var(")) {
    const ref = /^var\((--vl-[a-z0-9-]+)\)$/.exec(value)?.[1];
    if (!ref || seen.has(ref)) throw new Error(`Bad reference in ${name}: ${value}`);
    seen.add(ref);
    value = lookup(ref);
  }
  if (!value) throw new Error(`Token ${name} is not defined for ${theme}`);
  return value.toLowerCase();
};

const section = (from: string, to: string): string =>
  designMd.slice(designMd.indexOf(from), designMd.indexOf(to, designMd.indexOf(from)));

const cells = (row: string): string[] => row.split("|").slice(1, -1).map((cell) => cell.trim());
const ticked = (cell: string): string[] => [...cell.matchAll(/`([^`]+)`/g)].map((m) => m[1] ?? "");
// Data rows are table lines with backticked cells; a row may start with an empty cell (DESIGN.md 3.1 red-950).
const tableRows = (text: string): string[] => text.split("\n").filter((line) => line.startsWith("|") && line.includes("`"));

// DESIGN.md 3.1: | `name` | `#hex` | `name` | `#hex` |
const primitives = new Map<string, string>();
for (const row of tableRows(section("### 3.1", "### 3.2"))) {
  const [nameA, valueA, nameB, valueB] = cells(row).map((cell) => ticked(cell)[0] ?? "");
  if (nameA && valueA) primitives.set(nameA, valueA);
  if (nameB && valueB) primitives.set(nameB, valueB);
}

// DESIGN.md 3.2: | `a` / `b` | `#l1` / `#l2` | `#d1` / `#d2` | ... |
const semantic: Array<{ token: string; light: string; dark: string }> = [];
for (const row of tableRows(section("### 3.2", "### 3.3"))) {
  const [tokenCell = "", lightCell = "", darkCell = ""] = cells(row);
  const names = ticked(tokenCell);
  const lights = ticked(lightCell);
  const darks = ticked(darkCell);
  names.forEach((token, index) => {
    const light = lights.length === names.length ? lights[index] : lights[0];
    const dark = darks.length === names.length ? darks[index] : darks[0];
    if (light && dark) semantic.push({ token, light, dark });
  });
}

// DESIGN.md 3.2 status rows: | `x-fg` / `x-bg` | ... | ... | `light / dark` contrast of fg on its own tint |
const statusPairs = tableRows(section("### 3.2", "### 3.3")).flatMap((row) => {
  const [tokenCell = "", , , contrastCell = ""] = cells(row);
  const [fg, bg] = ticked(tokenCell);
  const status = /^(\w+)-fg$/.exec(fg ?? "")?.[1];
  if (!status || bg !== `${status}-bg`) return [];
  const [light, dark] = contrastCell.split("/").map((part) => part.trim());
  return [{ fg: `${status}-fg`, bg: `${status}-bg`, light, dark }];
});

// DESIGN.md 5.2: | `name` | size / line | weight | notes |
const typeScale = tableRows(section("### 5.2", "### 5.3")).map((row) => {
  const [nameCell = "", sizeCell = "", weight = ""] = cells(row);
  const [size, line] = sizeCell.split("/").map((part) => part.trim());
  return { name: ticked(nameCell)[0] ?? "", size, line, weight };
});

describe("tokens.css mirrors DESIGN.md", () => {
  test("the tables were parsed", () => {
    expect(primitives.size).toBeGreaterThanOrEqual(37);
    expect(semantic.length).toBeGreaterThanOrEqual(24);
    expect(typeScale.length).toBe(11);
  });

  test("every primitive has the DESIGN.md value", () => {
    for (const [name, value] of primitives) {
      expect(rootVars.get(`--vl-${name}`)?.toLowerCase(), name).toBe(value.toLowerCase());
    }
  });

  test.each(["light", "dark"] as const)("every semantic token resolves to its DESIGN.md value in %s", (theme) => {
    for (const { token, light, dark } of semantic) {
      expect(resolve(`--vl-${token}`, theme), `${token} (${theme})`).toBe((theme === "light" ? light : dark).toLowerCase());
    }
  });

  test("the dark block only overrides semantic tokens", () => {
    for (const name of darkVars.keys()) {
      expect(primitives.has(name.replace("--vl-", "")), name).toBe(false);
    }
  });

  test("the type scale matches DESIGN.md 5.2", () => {
    for (const { name, size, line, weight } of typeScale) {
      expect(rootVars.get(`--vl-text-${name}-size`), name).toBe(`${size}px`);
      expect(rootVars.get(`--vl-text-${name}-line-height`), name).toBe(`${line}px`);
      expect(rootVars.get(`--vl-text-${name}-weight`), name).toBe(weight);
    }
  });
});

const luminance = (hex: string): number => {
  const raw = hex.replace("#", "");
  const full = raw.length === 3 ? [...raw].map((c) => c + c).join("") : raw;
  const [r = 0, g = 0, b = 0] = [0, 2, 4]
    .map((i) => parseInt(full.slice(i, i + 2), 16) / 255)
    .map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

const contrast = (a: string, b: string): number => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
};

describe.each(["light", "dark"] as const)("contrast in %s (DESIGN.md 3.2 and 12.10)", (theme) => {
  const c = (fg: string, bg: string) => contrast(resolve(`--vl-${fg}`, theme), resolve(`--vl-${bg}`, theme));

  test.each(["fg", "fg-muted", "accent-text"])("%s text passes 4.5:1 on canvas, surface and muted", (fg) => {
    for (const bg of ["bg-canvas", "bg-surface", "bg-muted"]) {
      expect(c(fg, bg), `${fg} on ${bg}`).toBeGreaterThanOrEqual(4.5);
    }
  });

  // Status text is placed on canvas and surface (or its own tint, below), never on bg-muted.
  test.each(["danger-fg", "success-fg"])("%s text passes 4.5:1 on canvas and surface", (fg) => {
    for (const bg of ["bg-canvas", "bg-surface"]) {
      expect(c(fg, bg), `${fg} on ${bg}`).toBeGreaterThanOrEqual(4.5);
    }
  });

  test.each(["border-input", "focus-ring"])("%s passes 3:1 on canvas and surface", (fg) => {
    for (const bg of ["bg-canvas", "bg-surface"]) {
      expect(c(fg, bg), `${fg} on ${bg}`).toBeGreaterThanOrEqual(3);
    }
  });

  test.each([
    ["on-accent", "accent"],
    ["on-accent", "accent-hover"],
    ["on-accent", "accent-pressed"],
    ["on-danger", "danger-fill"],
    ["accent-text", "accent-subtle"],
    ["fg", "info-bg"],
    ["fg", "warning-bg"],
    ["fg", "danger-bg"],
    ["fg", "success-bg"],
  ])("%s on %s passes 4.5:1", (fg, bg) => {
    expect(c(fg, bg)).toBeGreaterThanOrEqual(4.5);
  });

  // Every status foreground is measured on its own tint, and the figure DESIGN.md 3.2 prints
  // must be the measured value to two decimals, so the table cannot drift again (CC-037).
  test("all four status pairs were read from DESIGN.md 3.2", () => {
    expect(statusPairs.map((pair) => pair.fg)).toEqual(["success-fg", "warning-fg", "danger-fg", "info-fg"]);
  });

  test.each(statusPairs)("$fg on $bg passes 4.5:1 and matches the DESIGN.md figure", (pair) => {
    const measured = c(pair.fg, pair.bg);
    expect(measured).toBeGreaterThanOrEqual(4.5);
    expect(measured.toFixed(2)).toBe(pair[theme]);
  });
});
