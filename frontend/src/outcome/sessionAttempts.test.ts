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
