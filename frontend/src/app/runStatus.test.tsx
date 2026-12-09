import { useQuery } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { delay, http, HttpResponse, type HttpHandler } from "msw";
import { createMemoryRouter } from "react-router";
import { RouterProvider } from "react-router/dom";
import { describe, expect, test } from "vitest";
import { createMockDb } from "../mocks/db";
import { FIXTURE_IDS } from "../mocks/fixtures";
import { createHandlers, errorBody } from "../mocks/handlers";
import { routes } from "../routes";
import { renderApp } from "../test/renderApp";
import { requestLog, resetRequestLog, server, testApiClient } from "../test/server";
import { ACTIVE_ACCOUNT_KEY } from "./activeAccount";
import { AppProviders } from "./AppProviders";
import { useFrozen, useRunStatus } from "./runStatus";

const RUN_BANNER = /An experiment run is in progress/;
const L1 = "GET /api/loadgen/status";
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

test("while L1 reports running, the banner shows and nothing but L1 is requested", async () => {
  const { requests } = renderApp({ scenario: "run-active", intervals: { runStatusMs: 50, unreadMs: 50 } });
  expect(await screen.findByText(RUN_BANNER)).toBeInTheDocument();
  await sleep(300);
  expect(requests.filter((entry) => entry === L1).length).toBeGreaterThanOrEqual(3);
  expect(requests.filter((entry) => entry !== L1)).toEqual([]);
});

test("controls that would send a request are disabled with the reason", async () => {
  renderApp({ scenario: "run-active" });
  await screen.findByText(RUN_BANNER);
  fireEvent.click(screen.getByRole("button", { name: "Find account" }));
  expect(screen.getByRole("button", { name: "Use this account" })).toBeDisabled();
  expect(screen.getAllByText("Paused while an experiment run is in progress.").length).toBeGreaterThan(0);
});

test("nothing but L1 is requested before L1 first answers", async () => {
  const { requests } = renderApp({
    overrides: [
      http.get("*/api/loadgen/status", async () => {
        await delay(150);
        return HttpResponse.json({ state: "idle", run_id: null, ends_at: null, checked_at: new Date().toISOString() });
      }),
    ],
  });
  await sleep(100);
  expect(requests).toEqual([L1]);
  await waitFor(() => expect(requests).toContain("GET /api/query/accounts?limit=50"));
});

test("a failing L1 counts as idle (SCREENS.md 1.6)", async () => {
  const { requests } = renderApp({ overrides: [http.get("*/api/loadgen/status", () => HttpResponse.json(errorBody("INTERNAL_ERROR", "x"), { status: 500 }))] });
  await waitFor(() => expect(requests).toContain("GET /api/query/accounts?limit=50"));
  expect(screen.queryByText(RUN_BANNER)).not.toBeInTheDocument();
});

// --- Demo runs (SCREENS.md 1.6, D368). A demo run never freezes; anything but mode "demo" does. ---

const DEMO_BANNER = /A demo run is in progress/;
const ACCOUNTS = "GET /api/query/accounts?limit=50";
/** An L1 answer with state running; `mode` is left out when undefined. */
const runningL1 = (mode?: unknown) =>
  http.get("*/api/loadgen/status", () =>
    HttpResponse.json({
      state: "running",
      run_id: "r-20261208T000000Z-abcd",
      ends_at: new Date(Date.now() + 600_000).toISOString(),
      checked_at: new Date().toISOString(),
      ...(mode === undefined ? {} : { mode }),
    }),
  );

/** Shows the provider's decision so each L1 row can be read directly. */
const Probe = () => {
  const { known, running, demoRunning } = useRunStatus();
  const frozen = useFrozen();
  return <output data-testid="probe">{JSON.stringify({ known, running, demoRunning, frozen })}</output>;
};

const renderProbe = (handler: HttpHandler) => {
  server.use(handler);
  render(
    <AppProviders client={testApiClient(200)} intervals={{ runStatusMs: 60_000, unreadMs: 60_000, statusMs: 60_000 }}>
      <Probe />
    </AppProviders>,
  );
};

const probe = () => JSON.parse(screen.getByTestId("probe").textContent ?? "{}") as Record<string, boolean>;

describe("the L1 decision table (SCREENS.md 1.6), row by row", () => {
  test("no answer yet since the page loaded: frozen", () => {
    renderProbe(
      http.get("*/api/loadgen/status", async () => {
        await delay(10_000);
        return HttpResponse.json({});
      }),
    );
    expect(probe()).toEqual({ known: false, running: false, demoRunning: false, frozen: true });
  });

  test("state idle: normal", async () => {
    renderProbe(http.get("*/api/loadgen/status", () => HttpResponse.json({ state: "idle", run_id: null, ends_at: null, checked_at: new Date().toISOString(), mode: null })));
    await waitFor(() => expect(probe()).toEqual({ known: true, running: false, demoRunning: false, frozen: false }));
  });

  test('state running and mode exactly "demo": normal, demo run', async () => {
    renderProbe(runningL1("demo"));
    await waitFor(() => expect(probe()).toEqual({ known: true, running: false, demoRunning: true, frozen: false }));
  });

  test.each([
    ["evaluation", "evaluation"],
    ["null", null],
    ["missing", undefined],
    ["an unknown string", "Demo"],
  ])("state running and mode %s: frozen", async (_label, mode) => {
    renderProbe(runningL1(mode));
    await waitFor(() => expect(probe()).toEqual({ known: true, running: true, demoRunning: false, frozen: true }));
  });

  test("the L1 request fails: treated as idle", async () => {
    renderProbe(http.get("*/api/loadgen/status", () => HttpResponse.json(errorBody("INTERNAL_ERROR", "x"), { status: 500 })));
    await waitFor(() => expect(probe()).toEqual({ known: true, running: false, demoRunning: false, frozen: false }));
  });
});

test("running in demo mode: reads go out and no run-lock banner shows", async () => {
  const { requests } = renderApp({ overrides: [runningL1("demo")] });
  await waitFor(() => expect(requests).toContain(ACCOUNTS));
  expect(screen.queryByText(RUN_BANNER)).not.toBeInTheDocument();
});

test.each([
  ["evaluation", "evaluation"],
  ["missing", undefined],
  ["an unknown string", "rehearsal"],
])("running with mode %s: frozen exactly as today", async (_label, mode) => {
  const { requests } = renderApp({ overrides: [runningL1(mode)], intervals: { runStatusMs: 50, unreadMs: 50 } });
  expect(await screen.findByText(RUN_BANNER)).toBeInTheDocument();
  await sleep(200);
  expect(requests.filter((entry) => entry !== L1)).toEqual([]);
});

test("a switch from a demo run to an evaluation run freezes at the next L1 answer", async () => {
  let mode = "demo";
  const { requests } = renderApp({
    intervals: { runStatusMs: 50 },
    overrides: [http.get("*/api/loadgen/status", () => HttpResponse.json({ state: "running", run_id: "r-1", ends_at: null, checked_at: new Date().toISOString(), mode }))],
  });
  await waitFor(() => expect(requests).toContain(ACCOUNTS));
  mode = "evaluation";
  expect(await screen.findByText(RUN_BANNER)).toBeInTheDocument();
  expect(screen.queryByText(DEMO_BANNER)).not.toBeInTheDocument();
  resetRequestLog();
  await sleep(200);
  expect(requests.filter((entry) => entry !== L1)).toEqual([]);
});

/** Stand-in for B2's useDemoQuery: plain useQuery polls of X1 and X2, outside useWalletQuery. */
const DemoPollsStandIn = () => {
  const client = testApiClient(200);
  const options = { refetchInterval: 50, meta: { tracksConnection: false } } as const;
  useQuery({ queryKey: ["x1"], queryFn: async () => (await client.GET("/api/demo/status")).response.status, ...options });
  useQuery({ queryKey: ["x2"], queryFn: async () => (await client.GET("/api/demo/live")).response.status, ...options });
  return null;
};

// Proves the shell side only: under run-active, X1 and X2 polls outside useWalletQuery go out and
// no wallet read does. B2 repeats it against the real useDemoQuery.
test("shell side only: while an evaluation run freezes the wallet, X1 and X2 still go out and no wallet read does", async () => {
  server.use(
    http.get("*/api/demo/status", () => HttpResponse.json({})),
    http.get("*/api/demo/live", () => HttpResponse.json({})),
    ...createHandlers(createMockDb(), { scenario: () => "run-active" }),
  );
  window.localStorage.setItem(ACTIVE_ACCOUNT_KEY, FIXTURE_IDS.aisyah);
  render(
    <AppProviders client={testApiClient(200)} intervals={{ runStatusMs: 50, unreadMs: 50, statusMs: 50 }}>
      <RouterProvider router={createMemoryRouter(routes, { initialEntries: ["/"] })} />
      <DemoPollsStandIn />
    </AppProviders>,
  );
  expect(await screen.findByText(RUN_BANNER)).toBeInTheDocument();
  await sleep(300);
  const x1 = requestLog.filter((entry) => entry === "GET /api/demo/status").length;
  const x2 = requestLog.filter((entry) => entry === "GET /api/demo/live").length;
  expect(x1).toBeGreaterThanOrEqual(3);
  expect(x2).toBeGreaterThanOrEqual(3);
  expect(requestLog.filter((entry) => entry !== L1 && !entry.startsWith("GET /api/demo/"))).toEqual([]);
});

test("when the run ends the banner clears and each read on screen refetches exactly once", async () => {
  const { requests, setScenario } = renderApp({ scenario: "run-active", intervals: { runStatusMs: 50 } });
  await screen.findByText(RUN_BANNER);
  setScenario("normal");
  resetRequestLog();
  await waitFor(() => expect(screen.queryByText(RUN_BANNER)).not.toBeInTheDocument());
  await sleep(300);
  const reads = requests.filter((entry) => entry !== L1);
  expect(reads.filter((entry) => entry === "GET /api/query/accounts?limit=50")).toHaveLength(1);
  expect(reads.filter((entry) => entry.startsWith("GET /api/accounts/"))).toHaveLength(1);
  expect(reads.filter((entry) => entry.startsWith("GET /api/notifications"))).toHaveLength(1);
});
