import { renderHook, waitFor } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import type { ReactNode } from "react";
import { describe, expect, test } from "vitest";
import { AppProviders } from "../app/AppProviders";
import { useConnectionLost } from "../app/connection";
import { useFrozen } from "../app/runStatus";
import { createMockDb } from "../mocks/db";
import { createHandlers } from "../mocks/handlers";
import type { Scenario } from "../mocks/scenarios";
import { requestLog, resetRequestLog, server, testApiClient } from "../test/server";
import { DemoIntervalsContext } from "./config";
import { applyFeed, EMPTY_LIVE } from "./polls";
import { demoStatusFixture, liveFeedFixture, liveSecondFixture } from "./testFixtures";
import type { DemoStatus, LiveFeed } from "./types";
import { useDemoStatus, useLiveFeed } from "./useDemoQuery";

const envelope = (code: string) => ({ error: { code, message: "m", retryable: false, request_id: "r" } });
const X1 = (entry: string) => entry.startsWith("GET /api/demo/status");
const X2 = (entry: string) => entry.startsWith("GET /api/demo/live");

/** Installs the wallet mock API once (for L1), then returns the provider tree. */
const wrapper = (scenario: Scenario = "normal") => {
  server.use(...createHandlers(createMockDb(), { scenario: () => scenario }));
  const Wrapper = ({ children }: { children: ReactNode }) => (
    <AppProviders client={testApiClient(200)} intervals={{ runStatusMs: 20 }}>
      <DemoIntervalsContext.Provider value={{ statusMs: 20, liveMs: 20 }}>{children}</DemoIntervalsContext.Provider>
    </AppProviders>
  );
  return Wrapper;
};

/** Mutable server state for X1 and X2, so a test can move the run along. */
const demoServer = () => {
  const state: { status: DemoStatus; live: () => Response } = {
    status: demoStatusFixture(),
    live: () => HttpResponse.json(envelope("DEMO_NOT_RUNNING"), { status: 404 }),
  };
  server.use(
    http.get("*/api/demo/status", () => HttpResponse.json(state.status)),
    http.get("*/api/demo/live", () => state.live()),
  );
  return state;
};

const useBoth = () => {
  const demo = useDemoStatus();
  const live = useLiveFeed(demo.status);
  return { demo, live, frozen: useFrozen(), lost: useConnectionLost() };
};

describe("X1", () => {
  test("polls every interval and is never paused by the read freeze", async () => {
    demoServer();
    const { result } = renderHook(useBoth, { wrapper: wrapper("run-active") });
    await waitFor(() => expect(result.current.frozen).toBe(true));
    resetRequestLog();
    await waitFor(() => expect(requestLog.filter(X1).length).toBeGreaterThanOrEqual(3));
    expect(result.current.demo.connection).toBe("ok");
  });

  test("connecting before the first answer", () => {
    demoServer();
    const { result } = renderHook(useBoth, { wrapper: wrapper() });
    expect(result.current.demo).toEqual({ status: null, connection: "connecting" });
  });

  test("a failure is lost contact, keeps the last state and never raises the connection-lost banner", async () => {
    const state = demoServer();
    state.status = demoStatusFixture({ phase: "observing", run_id: "r-1" });
    const { result } = renderHook(useBoth, { wrapper: wrapper() });
    await waitFor(() => expect(result.current.demo.status?.phase).toBe("observing"));
    server.use(http.get("*/api/demo/status", () => HttpResponse.error()));
    await waitFor(() => expect(result.current.demo.connection).toBe("lost"));
    expect(result.current.demo.status?.phase).toBe("observing");
    expect(result.current.lost).toBe(false);
  });

  test("a 5xx HTML page is lost contact too", async () => {
    server.use(http.get("*/api/demo/status", () => HttpResponse.text("<html>challenge</html>", { status: 503 })));
    const { result } = renderHook(useBoth, { wrapper: wrapper() });
    await waitFor(() => expect(result.current.demo.connection).toBe("lost"));
    expect(result.current.demo.status).toBeNull();
    expect(result.current.lost).toBe(false);
  });
});

describe("X2", () => {
  test.each(["idle", "preparing", "resetting", "blocked"] as const)("does not poll in %s", async (phase) => {
    const state = demoServer();
    state.status = demoStatusFixture({ phase });
    const { result } = renderHook(useBoth, { wrapper: wrapper() });
    await waitFor(() => expect(result.current.demo.status?.phase).toBe(phase));
    await waitFor(() => expect(requestLog.filter(X1).length).toBeGreaterThanOrEqual(4));
    expect(requestLog.filter(X2)).toEqual([]);
  });

  test.each(["warming_up", "fault_armed", "observing", "reporting"] as const)("polls in %s, never paused by the freeze", async (phase) => {
    const state = demoServer();
    state.status = demoStatusFixture({ phase, run_id: "r-1" });
    renderHook(useBoth, { wrapper: wrapper("run-active") });
    await waitFor(() => expect(requestLog.filter(X2).length).toBeGreaterThanOrEqual(2));
  });

  test("omits after_s until a second is held, then sends the newest t_s", async () => {
    const state = demoServer();
    state.status = demoStatusFixture({ phase: "warming_up", run_id: "r-1" });
    state.live = () => HttpResponse.json(liveFeedFixture("r-1", [liveSecondFixture(0), liveSecondFixture(1)]));
    const { result } = renderHook(useBoth, { wrapper: wrapper() });
    await waitFor(() => expect(result.current.live.seconds).toHaveLength(2));
    await waitFor(() => expect(requestLog.filter(X2)).toContain("GET /api/demo/live?after_s=1"));
    expect(requestLog.filter(X2)[0]).toBe("GET /api/demo/live");
  });

  test("a 404 DEMO_NOT_RUNNING is quiet and the run's seconds stay after the run", async () => {
    const state = demoServer();
    state.status = demoStatusFixture({ phase: "reporting", run_id: "r-1" });
    state.live = () => HttpResponse.json(liveFeedFixture("r-1", [liveSecondFixture(0), liveSecondFixture(1), liveSecondFixture(2)]));
    const { result } = renderHook(useBoth, { wrapper: wrapper() });
    await waitFor(() => expect(result.current.live.seconds).toHaveLength(3));
    state.live = () => HttpResponse.json(envelope("DEMO_NOT_RUNNING"), { status: 404 });
    resetRequestLog();
    await waitFor(() => expect(requestLog.filter(X2).length).toBeGreaterThanOrEqual(2));
    state.status = demoStatusFixture({ phase: "resetting", run_id: "r-1" });
    await waitFor(() => expect(result.current.demo.status?.phase).toBe("resetting"));
    expect(result.current.live.seconds).toHaveLength(3);
    expect(result.current.lost).toBe(false);
    expect(result.current.demo.connection).toBe("ok");
  });

  test("a new run_id clears the held seconds", async () => {
    const state = demoServer();
    state.status = demoStatusFixture({ phase: "observing", run_id: "r-1" });
    state.live = () => HttpResponse.json(liveFeedFixture("r-1", [liveSecondFixture(0), liveSecondFixture(1)]));
    const { result } = renderHook(useBoth, { wrapper: wrapper() });
    await waitFor(() => expect(result.current.live.runId).toBe("r-1"));
    state.live = () => HttpResponse.json(envelope("DEMO_NOT_RUNNING"), { status: 404 });
    state.status = demoStatusFixture({ phase: "warming_up", run_id: "r-2" });
    await waitFor(() => expect(result.current.live.seconds).toEqual([]));
    resetRequestLog();
    state.live = () => HttpResponse.json(liveFeedFixture("r-2", [liveSecondFixture(0)]));
    await waitFor(() => expect(result.current.live.runId).toBe("r-2"));
    // The new run's first poll asked for every second, not for those after the old run's newest.
    expect(requestLog.filter(X2)).not.toContain("GET /api/demo/live?after_s=1");
  });
});

describe("applyFeed", () => {
  const feed = (runId: string, ts: number[], extra: Partial<LiveFeed> = {}) => liveFeedFixture(runId, ts.map((t) => liveSecondFixture(t)), extra);

  test("merges seconds by t_s, newer values win, sorted", () => {
    const first = applyFeed(EMPTY_LIVE, feed("r-1", [0, 1, 2]));
    const second = applyFeed(first, liveFeedFixture("r-1", [liveSecondFixture(2, 99), liveSecondFixture(3)]));
    expect(second.seconds.map((s) => [s.t_s, s.transfers_ok])).toEqual([
      [0, 30],
      [1, 30],
      [2, 99],
      [3, 30],
    ]);
  });

  test("replaces samples and totals each time", () => {
    const sample = { t_s: 3, op: "transfer" as const, outcome: "ack" as const, latency_ms: 12 };
    const next = applyFeed(applyFeed(EMPTY_LIVE, feed("r-1", [0])), feed("r-1", [1], { samples: [sample] }));
    expect(next.samples).toEqual([sample]);
    expect(next.totals?.t_s).toBe(1);
  });

  test("a feed for another run replaces everything", () => {
    const next = applyFeed(applyFeed(EMPTY_LIVE, feed("r-1", [0, 1, 2])), feed("r-2", [0]));
    expect(next.runId).toBe("r-2");
    expect(next.seconds).toHaveLength(1);
  });

  test("totals.t_s -1 means no second has closed", () => {
    const next = applyFeed(EMPTY_LIVE, liveFeedFixture("r-1", [], { totals: { ...liveSecondFixture(-1, 0, 0) } }));
    expect(next.totals).toBeNull();
  });
});
