import { beforeEach, describe, expect, test } from "vitest";
import type { DemoStatus, LiveFeed } from "../demo/types";
import { server, testApiClient } from "../test/server";
import { createDemoHandlers, DEMO_MOCK_KEY, DEMO_MOCK_TIMING as T } from "./demoHandlers";
import type { Scenario } from "./scenarios";

let nowMs = Date.parse("2026-12-08T10:00:00.000Z");
let scenario: Scenario = "normal";
const advance = (ms: number) => {
  nowMs += ms;
};

beforeEach(() => {
  nowMs = Date.parse("2026-12-08T10:00:00.000Z");
  scenario = "normal";
  server.use(...createDemoHandlers({ scenario: () => scenario, now: () => nowMs, slowMs: 1 }));
});

const api = () => testApiClient(100);
const status = async (): Promise<DemoStatus> => {
  const { data } = await api().GET("/api/demo/status");
  if (!data) throw new Error("no status");
  return data;
};
const live = (afterS?: number) => api().GET("/api/demo/live", afterS === undefined ? {} : { params: { query: { after_s: afterS } } });
const keyed = (key: string) => ({ header: { "X-Demo-Key": key } });
const start = (key = DEMO_MOCK_KEY) => api().POST("/api/demo/runs", { params: keyed(key), body: { arm: "proactive", scenario: "slow-then-crash" } });
const fault = () => api().POST("/api/demo/runs/current/fault", { params: keyed(DEMO_MOCK_KEY) });
const abort = () => api().POST("/api/demo/runs/current/abort", { params: keyed(DEMO_MOCK_KEY) });
const kinds = (s: DemoStatus) => s.milestones.map((m) => m.kind);

describe("a simulated run, end to end", () => {
  test("idle, preparing, warming_up, fault_armed, observing, reporting, resetting, idle", async () => {
    expect((await status()).phase).toBe("idle");

    const started = await start();
    expect(started.response.status).toBe(202);
    expect(started.data).toMatchObject({ phase: "preparing", run_id: null, arm: "proactive", scenario: "slow-then-crash", theta: 0.25 });
    expect((await live()).response.status).toBe(404);

    advance(T.preparingMs);
    const warming = await status();
    expect(warming.phase).toBe("warming_up");
    expect(warming.run_id).toMatch(/^r-/);
    expect(kinds(warming)).toEqual(["load_started"]);

    advance(2500);
    const feed = (await live()).data as LiveFeed;
    expect(feed.run_id).toBe(warming.run_id);
    expect(feed.seconds.map((s) => s.t_s)).toEqual([0, 1]);
    expect(feed.totals.t_s).toBe(1);
    expect(((await live(0)).data as LiveFeed).seconds.map((s) => s.t_s)).toEqual([1]);

    expect((await fault()).response.status).toBe(409);
    advance(T.warmingMs - 2500);
    const armed = await status();
    expect(armed).toMatchObject({ phase: "fault_armed", fault_enabled: true });
    expect(armed.fault_deadline).toBe(new Date(nowMs + T.faultDeadlineMs).toISOString());
    expect(kinds(armed)).toEqual(["load_started", "fault_ready"]);

    const pressed = await fault();
    expect(pressed.response.status).toBe(202);
    expect(pressed.data?.fault_enabled).toBe(false);
    expect(kinds(pressed.data as DemoStatus)).toContain("fault_pressed");
    expect((await fault()).response.status).toBe(409);

    advance(T.injectDelayMs);
    const observing = await status();
    expect(observing.phase).toBe("observing");
    const injected = observing.milestones.find((m) => m.kind === "fault_injected");
    expect(injected?.t_inj_s).toBe(0);
    expect(observing.milestones.find((m) => m.kind === "load_started")?.t_inj_s).toBeLessThan(0);

    advance(T.promotionMs + 100);
    const promotedFirst = (await status()).milestones.filter((m) => m.kind === "promotion");
    expect(promotedFirst).toHaveLength(1);

    advance(T.observingMs - T.promotionMs - 100);
    const reporting = await status();
    expect(reporting.phase).toBe("reporting");
    expect(reporting.report).toMatchObject({ run_id: warming.run_id, outcome: "failover", basis: "live_estimate" });
    const promotedSecond = reporting.milestones.filter((m) => m.kind === "promotion");
    // Sent twice: the second replaces the first, so X1 holds one with a later time.
    expect(promotedSecond).toHaveLength(1);
    expect(promotedSecond[0]?.at).not.toBe(promotedFirst[0]?.at);
    expect(kinds(reporting)).toEqual(expect.arrayContaining(["act", "primary_frozen", "first_failed_write", "first_ack_after_promotion", "window_closed"]));

    advance(T.reportingMs);
    const resetting = await status();
    expect(resetting.phase).toBe("resetting");
    expect((await live()).response.status).toBe(404);
    expect((await abort()).response.status).toBe(409);

    advance(T.resettingMs);
    const done = await status();
    expect(done).toMatchObject({ phase: "idle", end_reason: "completed", run_id: warming.run_id });
    // Like the real API: after a completed run X1's message is the reset's last phase line (D605).
    expect(done.message).toBe("killed member back, switchback to patroni-0, 60 s of quiet");
    expect(done.report?.run_id).toBe(warming.run_id);
  });

  test("slow-recovers on the reactive arm ends with no failover and D389's nulls", async () => {
    await api().POST("/api/demo/runs", { params: keyed(DEMO_MOCK_KEY), body: { arm: "reactive", scenario: "slow-recovers" } });
    advance(T.preparingMs + T.warmingMs);
    await fault();
    advance(T.injectDelayMs + T.observingMs);
    const reporting = await status();
    expect(reporting.theta).toBeNull();
    expect(reporting.report).toMatchObject({ outcome: "no_failover", mttr_estimate_s: null, first_failed_at: null, promoted_member: null });
    expect(kinds(reporting)).not.toContain("promotion");
    expect(kinds(reporting)).not.toContain("first_failed_write");
  });

  test("a second Start while a run is held is 409 DEMO_BUSY", async () => {
    await start();
    const second = await start();
    expect(second.response.status).toBe(409);
    expect(second.error).toMatchObject({ error: { code: "DEMO_BUSY" } });
  });

  test("Abort: resetting, then idle with end reason aborted and no report", async () => {
    await start();
    advance(T.preparingMs + 500);
    const aborted = await abort();
    expect(aborted.response.status).toBe(202);
    expect(aborted.data?.message).toBe("Abort requested; the run is stopping and resetting.");
    advance(T.resettingMs);
    expect(await status()).toMatchObject({ phase: "idle", end_reason: "aborted", report: null });
  });

  test("abort when idle is 409 DEMO_NOT_RUNNING", async () => {
    const result = await abort();
    expect(result.response.status).toBe(409);
    expect(result.error).toMatchObject({ error: { code: "DEMO_NOT_RUNNING" } });
  });

  test("Inject fault not pressed by the deadline: the run stops by itself", async () => {
    await start();
    advance(T.preparingMs + T.warmingMs + T.faultDeadlineMs + 1);
    expect((await status()).phase).toBe("resetting");
    expect((await fault()).response.status).toBe(409);
    advance(T.resettingMs);
    expect(await status()).toMatchObject({ phase: "idle", end_reason: "aborted" });
  });
});

describe("the key (D378)", () => {
  test("a missing header is 422 and does not count", async () => {
    for (let i = 0; i < 6; i += 1) {
      const response = await fetch("http://localhost/api/demo/auth");
      expect(response.status).toBe(422);
    }
    expect((await api().GET("/api/demo/auth", { params: keyed(DEMO_MOCK_KEY) })).response.status).toBe(204);
  });

  test("a wrong key is 401; after five in 60 s every keyed route is 429, a correct key too, for 60 s", async () => {
    for (let i = 0; i < 5; i += 1) expect((await api().GET("/api/demo/auth", { params: keyed("nope") })).response.status).toBe(401);
    expect((await api().GET("/api/demo/auth", { params: keyed(DEMO_MOCK_KEY) })).response.status).toBe(429);
    expect((await start()).response.status).toBe(429);
    advance(60_001);
    expect((await api().GET("/api/demo/auth", { params: keyed(DEMO_MOCK_KEY) })).response.status).toBe(204);
  });

  test("wrong keys older than 60 s drop out of the count", async () => {
    for (let i = 0; i < 4; i += 1) await api().GET("/api/demo/auth", { params: keyed("nope") });
    advance(61_000);
    await api().GET("/api/demo/auth", { params: keyed("nope") });
    expect((await api().GET("/api/demo/auth", { params: keyed(DEMO_MOCK_KEY) })).response.status).toBe(204);
  });

  test("a wrong key on Start is 401 DEMO_BAD_KEY and starts nothing", async () => {
    const result = await start("nope");
    expect(result.error).toMatchObject({ error: { code: "DEMO_BAD_KEY" } });
    expect((await status()).phase).toBe("idle");
  });
});

describe("the existing failure scenarios apply", () => {
  test("network-error fails every demo route", async () => {
    scenario = "network-error";
    await expect(api().GET("/api/demo/status")).rejects.toThrow();
  });

  test("timeout never answers, so the client's timeout fires", async () => {
    scenario = "timeout";
    await expect(api().GET("/api/demo/status")).rejects.toMatchObject({ name: expect.stringMatching(/TimeoutError|AbortError/) });
  });
});
