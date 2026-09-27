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
