import { http, HttpResponse } from "msw";
import { afterEach, describe, expect, test, vi } from "vitest";
import { requestLog, server, testApiClient } from "../test/server";
import { checkDemoKey, readGhostRun, sendDemoCommand } from "./client";
import { demoStatusFixture } from "./testFixtures";

const KEY = "s3cret-demo-key";
const envelope = (code: string, message = "why") => ({ error: { code, message, retryable: false, request_id: "r-9" } });

afterEach(() => {
  vi.restoreAllMocks();
});

/** Each handler records the X-Demo-Key header its request carried. */
const allHandlers = (seen: Record<string, string | null> = {}) => {
  const note = (request: Request) => {
    seen[`${request.method} ${new URL(request.url).pathname}`] = request.headers.get("X-Demo-Key");
  };
  return [
    http.get("*/ghosts/:file", ({ request }) => (note(request), HttpResponse.json({}, { status: 404 }))),
    http.get("*/api/demo/auth", ({ request }) => (note(request), new HttpResponse(null, { status: 204 }))),
    http.post("*/api/demo/runs", ({ request }) => (note(request), HttpResponse.json(demoStatusFixture({ phase: "preparing" }), { status: 202 }))),
    http.post("*/api/demo/runs/current/fault", ({ request }) => (note(request), HttpResponse.json(demoStatusFixture({ phase: "fault_armed" }), { status: 202 }))),
    http.post("*/api/demo/runs/current/abort", ({ request }) => (note(request), HttpResponse.json(demoStatusFixture({ phase: "reporting" }), { status: 202 }))),
    http.post("*/api/demo/runs/current/decision", ({ request }) => (note(request), HttpResponse.json(demoStatusFixture({ phase: "observing" }), { status: 202 }))),
  ];
};

describe("the demo key travels only in the header, only on X3 to X6", () => {
  test("X3 to X6 carry it; X7 does not; no URL holds it", async () => {
    const seen: Record<string, string | null> = {};
    server.use(...allHandlers(seen));
    const api = testApiClient();
    await readGhostRun(api, "reactive-slow-then-crash").catch(() => undefined);
    await checkDemoKey(api, KEY);
    await sendDemoCommand(api, { kind: "start", body: { arm: "proactive", scenario: "slow-then-crash" } }, KEY);
    await sendDemoCommand(api, { kind: "fault" }, KEY);
    await sendDemoCommand(api, { kind: "abort" }, KEY);
    await sendDemoCommand(api, { kind: "decision", body: { decision: "approve" } }, KEY);
    expect(seen).toEqual({
      "GET /ghosts/reactive-slow-then-crash.json": null,
      "GET /api/demo/auth": KEY,
      "POST /api/demo/runs": KEY,
      "POST /api/demo/runs/current/fault": KEY,
      "POST /api/demo/runs/current/abort": KEY,
      "POST /api/demo/runs/current/decision": KEY,
    });
    expect(requestLog.join("\n")).not.toContain(KEY);
  });

  test("no debug record and no console output holds the key", async () => {
    server.use(http.post("*/api/demo/runs/current/fault", () => HttpResponse.json(envelope("DEMO_BAD_KEY"), { status: 401 })));
    const logged: unknown[] = [];
    const record = (...args: unknown[]) => logged.push(...args);
    vi.spyOn(console, "log").mockImplementation(record);
    vi.spyOn(console, "groupCollapsed").mockImplementation(record);
    vi.spyOn(console, "warn").mockImplementation(record);
    vi.spyOn(console, "error").mockImplementation(record);
    const result = await sendDemoCommand(testApiClient(), { kind: "fault" }, KEY);
    const check = await checkDemoKey(testApiClient(), KEY);
    expect(JSON.stringify(result)).not.toContain(KEY);
    expect(JSON.stringify(check)).not.toContain(KEY);
    expect(JSON.stringify(logged)).not.toContain(KEY);
  });
});

describe("readGhostRun (X7)", () => {
  test("reads /ghosts/{id}.json once and throws on a failure", async () => {
    server.use(http.get("*/ghosts/:file", () => HttpResponse.text("missing", { status: 404 })));
    await expect(readGhostRun(testApiClient(), "proactive-slow-then-crash")).rejects.toThrow();
    expect(requestLog).toEqual(["GET /ghosts/proactive-slow-then-crash.json"]);
  });
});

describe("sendDemoCommand", () => {
  test("a 202 gives the DemoStatus body", async () => {
    server.use(...allHandlers());
    const result = await sendDemoCommand(testApiClient(), { kind: "start", body: { arm: "reactive", scenario: "slow-recovers" } }, KEY);
    expect(result).toMatchObject({ ok: true, status: { phase: "preparing" } });
  });

  test("a 401 DEMO_BAD_KEY says the key was rejected", async () => {
    server.use(http.post("*/api/demo/runs", () => HttpResponse.json(envelope("DEMO_BAD_KEY"), { status: 401 })));
    const result = await sendDemoCommand(testApiClient(), { kind: "start", body: { arm: "reactive", scenario: "slow-recovers" } }, KEY);
    expect(result).toMatchObject({ ok: false, keyRejected: true, alert: { variant: "danger" } });
  });

  test("a 409 DEMO_BUSY is a warning and keeps the key", async () => {
    server.use(http.post("*/api/demo/runs", () => HttpResponse.json(envelope("DEMO_BUSY"), { status: 409 })));
    const result = await sendDemoCommand(testApiClient(), { kind: "start", body: { arm: "reactive", scenario: "slow-recovers" } }, KEY);
    expect(result).toMatchObject({ ok: false, keyRejected: false, alert: { title: "Another run is in progress. Wait for it to finish." } });
    if (!result.ok) expect(result.debug).toMatchObject({ method: "POST", path: "/api/demo/runs", status: 409, code: "DEMO_BUSY", requestId: "r-9" });
  });

  test("a timeout is the no-answer alert and is never repeated", async () => {
    let calls = 0;
    server.use(
      http.post("*/api/demo/runs/current/fault", async () => {
        calls += 1;
        await new Promise(() => undefined);
        return HttpResponse.json({});
      }),
    );
    const result = await sendDemoCommand(testApiClient(50), { kind: "fault" }, KEY);
    expect(result).toMatchObject({ ok: false, alert: { title: "No answer from the control API. Check the phase list before pressing again." } });
    if (!result.ok) expect(result.debug.kind).toBe("timeout");
    expect(calls).toBe(1);
  });

  test("a 202 whose body is not a DemoStatus is the no-answer alert", async () => {
    server.use(http.post("*/api/demo/runs/current/abort", () => HttpResponse.text("<html></html>", { status: 202 })));
    const result = await sendDemoCommand(testApiClient(), { kind: "abort" }, KEY);
    expect(result).toMatchObject({ ok: false, keyRejected: false });
  });
});

describe("sendDemoCommand decision (X8)", () => {
  test.each(["approve", "decline"] as const)("sends {decision: %s} once and returns the 202 DemoStatus", async (decision) => {
    const bodies: unknown[] = [];
    server.use(
      http.post("*/api/demo/runs/current/decision", async ({ request }) => {
        bodies.push(await request.json());
        return HttpResponse.json(demoStatusFixture({ phase: "observing", message: "Decline sent." }), { status: 202 });
      }),
    );
    const result = await sendDemoCommand(testApiClient(), { kind: "decision", body: { decision } }, KEY);
    expect(bodies).toEqual([{ decision }]);
    expect(result).toMatchObject({ ok: true, status: { phase: "observing", message: "Decline sent." } });
    if (result.ok) expect(result.debug).toMatchObject({ method: "POST", path: "/api/demo/runs/current/decision", status: 202 });
  });

  test.each([
    [409, envelope("DEMO_WRONG_PHASE", "The decision window is closed."), "The decision window has closed.", "The decision window is closed.", false],
    [401, envelope("DEMO_BAD_KEY"), "Key not accepted. Check it and try again.", null, true],
    [429, envelope("DEMO_RATE_LIMITED"), "Too many wrong keys. Controls unlock in a minute.", null, false],
    [422, envelope("VALIDATION_ERROR"), "No answer from the control API. Check the phase list before pressing again.", null, false],
  ])("%i is its alert", async (status, body, title, detail, keyRejected) => {
    server.use(http.post("*/api/demo/runs/current/decision", () => HttpResponse.json(body, { status })));
    const result = await sendDemoCommand(testApiClient(), { kind: "decision", body: { decision: "approve" } }, KEY);
    expect(result).toMatchObject({ ok: false, keyRejected, alert: { title, detail } });
  });

  test("a timeout is the no-answer alert and is never repeated", async () => {
    let calls = 0;
    server.use(
      http.post("*/api/demo/runs/current/decision", async () => {
        calls += 1;
        await new Promise(() => undefined);
        return HttpResponse.json({});
      }),
    );
    const result = await sendDemoCommand(testApiClient(50), { kind: "decision", body: { decision: "decline" } }, KEY);
    expect(result).toMatchObject({ ok: false, alert: { title: "No answer from the control API. Check the phase list before pressing again." } });
    expect(calls).toBe(1);
  });
});

describe("checkDemoKey (X3)", () => {
  test.each([
    [204, null, "accepted"],
    [401, envelope("DEMO_BAD_KEY"), "rejected"],
    [429, envelope("DEMO_RATE_LIMITED"), "rate_limited"],
    [422, envelope("VALIDATION_ERROR"), "no_answer"],
    [502, "<html>bad gateway</html>", "no_answer"],
  ])("%i is %s", async (status, body, expected) => {
    server.use(
      http.get("*/api/demo/auth", () =>
        body === null ? new HttpResponse(null, { status }) : typeof body === "string" ? HttpResponse.text(body, { status }) : HttpResponse.json(body, { status }),
      ),
    );
    expect((await checkDemoKey(testApiClient(), KEY)).result).toBe(expected);
  });

  test("a network error is no answer", async () => {
    server.use(http.get("*/api/demo/auth", () => HttpResponse.error()));
    expect((await checkDemoKey(testApiClient(), KEY)).result).toBe("no_answer");
  });
});
