// @vitest-environment node
import { describe, expect, test } from "vitest";
import { isConnectionFailure, ReadError, runRead } from "./reads";

const envelope = (code: string) => ({ error: { code, message: "m", retryable: false, request_id: "req-7" } });
const meta = { method: "GET", path: "/api/query/accounts/x" };

describe("runRead", () => {
  test("returns the data of a 2xx response", async () => {
    await expect(runRead(meta, async () => ({ data: { ok: 1 }, response: new Response(null, { status: 200 }) }))).resolves.toEqual({ ok: 1 });
  });

  test("an error envelope becomes a ReadError with status, code and request_id", async () => {
    const failure = runRead(meta, async () => ({ error: envelope("ACCOUNT_NOT_FOUND"), response: new Response(null, { status: 404 }) }));
    await expect(failure).rejects.toBeInstanceOf(ReadError);
    await expect(failure).rejects.toMatchObject({ status: 404, kind: "envelope", code: "ACCOUNT_NOT_FOUND", debug: { requestId: "req-7" } });
  });

  test("a body without the envelope is unparseable", async () => {
    await expect(runRead(meta, async () => ({ error: "Bad gateway", response: new Response(null, { status: 502 }) }))).rejects.toMatchObject({
      status: 502,
      kind: "unparseable",
    });
  });

  test.each([
    [new DOMException("t", "TimeoutError"), "timeout"],
    [new TypeError("fetch failed"), "network"],
  ])("a thrown %s has no status and kind %s", async (error, kind) => {
    await expect(runRead(meta, async () => Promise.reject(error))).rejects.toMatchObject({ status: null, kind });
  });
});

describe("isConnectionFailure (SCREENS.md 3)", () => {
  const readError = (status: number | null, kind: "timeout" | "network" | "envelope" | "unparseable") =>
    new ReadError({ method: "GET", path: "/p", status, kind, code: null, requestId: null, transactionId: null, elapsedMs: 1, startedAtUtc: "t" });

  test.each([
    [readError(null, "timeout"), true],
    [readError(null, "network"), true],
    [readError(503, "envelope"), true],
    [readError(404, "envelope"), false],
    [readError(500, "envelope"), false],
    [new Error("render bug"), false],
  ])("%s -> %s", (error, expected) => {
    expect(isConnectionFailure(error)).toBe(expected);
  });
});
