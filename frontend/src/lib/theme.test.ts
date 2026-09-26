import { act, renderHook } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { THEME_STORAGE_KEY, readThemeChoice, resolveTheme, saveThemeChoice, useTheme } from "./theme";

// jsdom tests get an http import.meta.url, so resolve from the Vitest root (frontend/).
const html = readFileSync(resolve(process.cwd(), "index.html"), "utf8");
const inlineScript = /<script id="theme-init">([\s\S]*?)<\/script>/.exec(html)?.[1] ?? "";

const mockPrefersDark = (matches: boolean) =>
  vi.spyOn(window, "matchMedia").mockImplementation((query: string) => ({
    matches,
    media: query,
    onchange: null,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    addListener: () => undefined,
    removeListener: () => undefined,
    dispatchEvent: () => false,
  }));

const runInlineScript = () => {
  // Runs the exact text shipped in index.html.
  new Function(inlineScript)();
};

beforeEach(() => {
  window.localStorage.clear();
  document.documentElement.removeAttribute("data-theme");
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("inline head script (DESIGN.md 11)", () => {
  test("exists in index.html before the module script", () => {
    expect(inlineScript).not.toBe("");
    expect(html.indexOf('id="theme-init"')).toBeLessThan(html.indexOf('type="module"'));
  });

  test.each([
    ["dark", false, "dark"],
    ["light", true, "light"],
    ["system", true, "dark"],
    ["system", false, "light"],
    [null, true, "dark"],
    ["purple", false, "light"],
  ] as const)("stored %s with prefers-dark %s sets %s", (stored, prefersDark, expected) => {
    if (stored !== null) window.localStorage.setItem(THEME_STORAGE_KEY, stored);
    mockPrefersDark(prefersDark);
    runInlineScript();
    expect(document.documentElement.dataset.theme).toBe(expected);
  });

  test("falls back to System when localStorage throws", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    mockPrefersDark(true);
    runInlineScript();
    expect(document.documentElement.dataset.theme).toBe("dark");
  });
});

describe("theme.ts", () => {
  test("readThemeChoice returns system for missing, invalid or blocked storage", () => {
    expect(readThemeChoice()).toBe("system");
    window.localStorage.setItem(THEME_STORAGE_KEY, "purple");
    expect(readThemeChoice()).toBe("system");
    window.localStorage.setItem(THEME_STORAGE_KEY, "dark");
    expect(readThemeChoice()).toBe("dark");
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    expect(readThemeChoice()).toBe("system");
    expect(warn).toHaveBeenCalled();
  });

  test("saveThemeChoice reports and warns on failure instead of throwing", () => {
    expect(saveThemeChoice("light")).toBe(true);
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("quota");
    });
    expect(saveThemeChoice("dark")).toBe(false);
    expect(warn).toHaveBeenCalled();
  });

  test("resolveTheme follows the system only for the system choice", () => {
    expect(resolveTheme("system", true)).toBe("dark");
    expect(resolveTheme("system", false)).toBe("light");
    expect(resolveTheme("light", true)).toBe("light");
    expect(resolveTheme("dark", false)).toBe("dark");
  });

  test("useTheme applies and saves the choice", () => {
    mockPrefersDark(false);
    const { result } = renderHook(() => useTheme());
    expect(result.current.choice).toBe("system");
    expect(document.documentElement.dataset.theme).toBe("light");
    act(() => result.current.setChoice("dark"));
    expect(document.documentElement.dataset.theme).toBe("dark");
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBe("dark");
  });
});
