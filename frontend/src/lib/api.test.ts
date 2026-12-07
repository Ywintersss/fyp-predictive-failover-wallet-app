// @vitest-environment node
import { describe, expect, test, vi } from "vitest";
import { ERROR_CODES, classify, classifyCheck, createApiClient, isErrorEnvelope, logRequest, runCheck, runRequest, type ErrorCode, type RawResult } from "./api";

const envelope = (code: ErrorCode) => ({
  error: { code, message: "m", retryable: false, request_id: "req-1" },
});
const response = (status: number, body: unknown): RawResult => ({ kind: "response", status, body });

describe("classify: every row of SCREENS.md 2.2", () => {
  test.each([201, 200])("%s is sent", (status) => {
    expect(classify(response(status, {}))).toEqual({ state: "sent", status });
  });

  test.each([undefined, "ok", null])("201 with body %j is unknown, not sent", (body) => {
    expect(classify(response(201, body))).toEqual({ state: "unknown", status: 201, kind: "unparseable", code: null });
  });

  test.each(["VALIDATION_ERROR", "SAME_ACCOUNT", "CURRENCY_MISMATCH", "INSUFFICIENT_FUNDS"] as const)("422 %s is rejected", (code) => {
    expect(classify(response(422, envelope(code)))).toMatchObject({ state: "rejected", status: 422, code });
  });

  test("404 ACCOUNT_NOT_FOUND is rejected", () => {
    expect(classify(response(404, envelope("ACCOUNT_NOT_FOUND")))).toMatchObject({ state: "rejected", code: "ACCOUNT_NOT_FOUND" });
  });

  test("409 IDEMPOTENCY_CONFLICT is failed", () => {
    expect(classify(response(409, envelope("IDEMPOTENCY_CONFLICT")))).toMatchObject({ state: "failed", code: "IDEMPOTENCY_CONFLICT" });
  });

  test.each(["DB_UNAVAILABLE", "UPSTREAM_UNAVAILABLE"] as const)("503 %s is failed", (code) => {
    expect(classify(response(503, envelope(code)))).toMatchObject({ state: "failed", status: 503, code });
  });

  test.each(["TimeoutError", "AbortError"])("a thrown %s is unknown with kind timeout", (name) => {
    expect(classify({ kind: "thrown", error: new DOMException("x", name) })).toEqual({ state: "unknown", status: null, kind: "timeout", code: null });
  });

  test("no HTTP response (TypeError) is unknown with kind network", () => {
    expect(classify({ kind: "thrown", error: new TypeError("fetch failed") })).toEqual({ state: "unknown", status: null, kind: "network", code: null });
  });

  test("an unreadable body is unknown with kind unparseable", () => {
    expect(classify({ kind: "thrown", error: new SyntaxError("bad json") })).toMatchObject({ state: "unknown", kind: "unparseable" });
  });

  test.each([
    [500, envelope("INTERNAL_ERROR")],
    [502, "Bad gateway"],
    [404, { detail: "Not Found" }],
    [204, undefined],
    [503, envelope("INSUFFICIENT_FUNDS")],
    [422, envelope("TRANSACTION_NOT_FOUND")],
  ])("status %s with body %j is unknown", (status, body) => {
    expect(classify(response(status, body)).state).toBe("unknown");
  });

  test("an envelope with a mismatched code keeps the code for debugging", () => {
    expect(classify(response(503, envelope("INSUFFICIENT_FUNDS")))).toEqual({ state: "unknown", status: 503, kind: "envelope", code: "INSUFFICIENT_FUNDS" });
  });
});

describe("isErrorEnvelope", () => {
  test("requires every field and a known code", () => {
    expect(isErrorEnvelope(envelope("DB_UNAVAILABLE"))).toBe(true);
    expect(isErrorEnvelope({ error: { code: "NOPE", message: "m", retryable: false, request_id: "r" } })).toBe(false);
    expect(isErrorEnvelope({ error: { code: "DB_UNAVAILABLE", message: "m", retryable: "no", request_id: "r" } })).toBe(false);
    expect(isErrorEnvelope(null)).toBe(false);
    expect(isErrorEnvelope("DB_UNAVAILABLE")).toBe(false);
  });

  test("ERROR_CODES has the contract's 16 codes", () => {
    expect(ERROR_CODES).toHaveLength(16);
  });
});

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

const transferBody = {
  id: "0b6f6b8e-6a4e-4a5b-9d51-3a2d7f6e1c20",
  from_account_id: "7c1d2a3b-4e5f-4a6b-8c7d-9e0f1a2b3c4d",
  to_account_id: "1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d",
  amount: "250.00",
};

const postTransfer = (fetchImpl: (request: Request) => Promise<Response>, timeoutMs?: number) => {
  const client = createApiClient({ baseUrl: "http://test", fetch: fetchImpl, timeoutMs });
  return runRequest({ method: "POST", path: "/api/transfers", transactionId: transferBody.id }, () =>
    client.POST("/api/transfers", { body: transferBody }),
  );
};

describe("runRequest with the real openapi-fetch client", () => {
  test("201 returns sent with the data", async () => {
    const result = await postTransfer(async () => json(201, { id: transferBody.id }));
    expect(result.outcome.state).toBe("sent");
    expect(result.data).toEqual({ id: transferBody.id });
    expect(result.debug).toMatchObject({ method: "POST", path: "/api/transfers", status: 201, transactionId: transferBody.id, kind: null });
  });

  test("503 envelope returns failed with the request_id in debug", async () => {
    const result = await postTransfer(async () => json(503, envelope("DB_UNAVAILABLE")));
    expect(result.outcome).toMatchObject({ state: "failed", code: "DB_UNAVAILABLE" });
    expect(result.data).toBeUndefined();
    expect(result.debug.requestId).toBe("req-1");
  });

  test("a plain-text 500 is unknown and unparseable", async () => {
    const result = await postTransfer(async () => new Response("oops", { status: 500 }));
    expect(result.outcome).toMatchObject({ state: "unknown", kind: "unparseable", status: 500 });
  });

  test("a 201 with a non-JSON body is unknown, never sent", async () => {
    const result = await postTransfer(async () => new Response("not json", { status: 201, headers: { "Content-Type": "application/json" } }));
    expect(result.outcome.state).toBe("unknown");
  });

  test("a network error is unknown", async () => {
    const result = await postTransfer(async () => {
      throw new TypeError("fetch failed");
    });
    expect(result.outcome).toMatchObject({ state: "unknown", kind: "network" });
    expect(result.debug.status).toBeNull();
  });

  test("every request carries the timeout, which turns a hang into unknown", async () => {
    const hanging = (request: Request) =>
      new Promise<Response>((_resolve, reject) => {
        request.signal.addEventListener("abort", () => reject(request.signal.reason));
      });
    const result = await postTransfer(hanging, 20);
    expect(result.outcome).toMatchObject({ state: "unknown", kind: "timeout" });
    expect(result.debug.elapsedMs).toBeGreaterThanOrEqual(15);
  });

  test("the request is made once: nothing retries", async () => {
    let calls = 0;
    await postTransfer(async () => {
      calls += 1;
      return json(503, envelope("DB_UNAVAILABLE"));
    });
    expect(calls).toBe(1);
  });
});

describe("request log (SCREENS.md 2.3)", () => {
  const debug = {
    method: "POST",
    path: "/api/transfers",
    status: null,
    kind: "timeout" as const,
    code: null,
    requestId: null,
    transactionId: "7f1c2b3a-4d5e-4f60-8a71-b2c3d4e5f607",
    elapsedMs: 5001,
    startedAtUtc: "2026-09-26T10:00:00.000Z",
  };

  test("debug mode logs one collapsed group per request", () => {
    const group = vi.spyOn(console, "groupCollapsed").mockImplementation(() => undefined);
    const log = vi.spyOn(console, "log").mockImplementation(() => undefined);
    const end = vi.spyOn(console, "groupEnd").mockImplementation(() => undefined);
    logRequest(debug, true);
    expect(group).toHaveBeenCalledWith("[api] POST /api/transfers no response (5001 ms)");
    expect(log).toHaveBeenCalledWith("[api]", debug);
    expect(end).toHaveBeenCalledOnce();
  });

  test("nothing is logged when debug is off", () => {
    const group = vi.spyOn(console, "groupCollapsed").mockImplementation(() => undefined);
    logRequest(debug, false);
    expect(group).not.toHaveBeenCalled();
  });

  test("runRequest logs the request it ran", async () => {
    const group = vi.spyOn(console, "groupCollapsed").mockImplementation(() => undefined);
    vi.spyOn(console, "log").mockImplementation(() => undefined);
    vi.spyOn(console, "groupEnd").mockImplementation(() => undefined);
    await runRequest({ method: "GET", path: "/api/loadgen/status" }, async () => ({ data: {}, response: new Response(null, { status: 200 }) }));
    expect(group).toHaveBeenCalledWith(expect.stringMatching(/^\[api\] GET \/api\/loadgen\/status 200 \(\d+ ms\)$/));
  });
});

describe("the returned ID must match the ID sent (CC-040, CC-045)", () => {
  const sentId = "0b6f6b8e-6a4e-4a5b-9d51-3a2d7f6e1c20";

  test.each([201, 200])("%s with the same id is sent", (status) => {
    expect(classify(response(status, { id: sentId }), { expectedId: sentId })).toEqual({ state: "sent", status });
  });

  test.each([
    [{ id: "11111111-1111-4111-8111-111111111111" }],
    [{}],
    [{ id: null }],
  ])("201 with %j is unknown with kind id_mismatch", (body) => {
    expect(classify(response(201, body), { expectedId: sentId })).toEqual({ state: "unknown", status: 201, kind: "id_mismatch", code: null });
  });

  test("runRequest passes expectedId to classify", async () => {
    const client = createApiClient({ baseUrl: "http://test", fetch: async () => json(201, { id: "11111111-1111-4111-8111-111111111111" }) });
    const result = await runRequest({ method: "POST", path: "/api/transfers", transactionId: sentId, expectedId: sentId }, () =>
      client.POST("/api/transfers", { body: { ...transferBody, id: sentId } }),
    );
    expect(result.outcome).toMatchObject({ state: "unknown", kind: "id_mismatch" });
    expect(result.data).toBeUndefined();
    expect(result.debug.kind).toBe("id_mismatch");
  });

  test.each([
    [sentId.toUpperCase(), sentId],
    [sentId, sentId.toUpperCase()],
  ])("case does not matter: %s returned for %s is sent", (returned, expected) => {
    expect(classify(response(201, { id: returned }), { expectedId: expected })).toEqual({ state: "sent", status: 201 });
  });

  test("on id_mismatch the debug record keeps the sent and the returned ID", async () => {
    const other = "11111111-1111-4111-8111-111111111111";
    const client = createApiClient({ baseUrl: "http://test", fetch: async () => json(201, { id: other }) });
    const result = await runRequest({ method: "POST", path: "/api/transfers", transactionId: sentId, expectedId: sentId }, () =>
      client.POST("/api/transfers", { body: { ...transferBody, id: sentId } }),
    );
    expect(result.debug).toMatchObject({ transactionId: sentId, returnedId: other });
  });

  test("a success body with no id records the returned ID as null", async () => {
    const client = createApiClient({ baseUrl: "http://test", fetch: async () => json(201, {}) });
    const result = await runRequest({ method: "POST", path: "/api/transfers", transactionId: sentId, expectedId: sentId }, () =>
      client.POST("/api/transfers", { body: { ...transferBody, id: sentId } }),
    );
    expect(result.debug.returnedId).toBeNull();
  });
});

describe("classifyCheck: T3 for Check status (SCREENS.md 2.1)", () => {
  const id = "0b6f6b8e-6a4e-4a5b-9d51-3a2d7f6e1c20";

  test("200 for this ID is sent", () => {
    expect(classifyCheck(response(200, { id }), id)).toEqual({ state: "sent" });
  });

  test("200 for this ID in another case is sent", () => {
    expect(classifyCheck(response(200, { id: id.toUpperCase() }), id)).toEqual({ state: "sent" });
  });

  test("runCheck records the returned ID on id_mismatch", async () => {
    const other = "11111111-1111-4111-8111-111111111111";
    const client = createApiClient({ baseUrl: "http://test", fetch: async () => json(200, { id: other }) });
    const result = await runCheck(client, id);
    expect(result.debug).toMatchObject({ kind: "id_mismatch", transactionId: id, returnedId: other });
  });

  test("404 TRANSACTION_NOT_FOUND is not_sent", () => {
    expect(classifyCheck(response(404, envelope("TRANSACTION_NOT_FOUND")), id)).toEqual({ state: "not_sent" });
  });

  test.each([
    [response(200, { id: "11111111-1111-4111-8111-111111111111" }), "id_mismatch"],
    [response(404, { detail: "Not Found" }), "unparseable"],
    [response(404, envelope("ACCOUNT_NOT_FOUND")), "envelope"],
    [response(503, envelope("DB_UNAVAILABLE")), "envelope"],
    [{ kind: "thrown", error: new DOMException("t", "TimeoutError") } as RawResult, "timeout"],
    [{ kind: "thrown", error: new TypeError("fetch failed") } as RawResult, "network"],
  ])("%j stays unknown (%s)", (result, kind) => {
    expect(classifyCheck(result, id)).toMatchObject({ state: "unknown", kind });
  });

  test("runCheck asks T3 on the primary and returns the transaction when sent", async () => {
    const seen: string[] = [];
    const client = createApiClient({
      baseUrl: "http://test",
      fetch: async (request) => {
        seen.push(new URL(request.url).pathname);
        return json(200, { id });
      },
    });
    const result = await runCheck(client, id);
    expect(seen).toEqual([`/api/transactions/${id}`]);
    expect(result.outcome).toEqual({ state: "sent" });
    expect(result.transaction).toEqual({ id });
    expect(result.debug).toMatchObject({ method: "GET", status: 200, transactionId: id, kind: null });
  });
});
