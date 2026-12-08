import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { createMemoryRouter } from "react-router";
import { RouterProvider } from "react-router/dom";
import { describe, expect, test } from "vitest";
import { AppProviders } from "../app/AppProviders";
import { DemoIntervalsContext } from "../demo/config";
import { demoStatusFixture, liveFeedFixture, liveSecondFixture } from "../demo/testFixtures";
import { createMockDb } from "../mocks/db";
import { createDemoHandlers, DEMO_MOCK_KEY, DEMO_MOCK_TIMING as T } from "../mocks/demoHandlers";
import { createHandlers } from "../mocks/handlers";
import { routes } from "../routes";
import { renderApp } from "../test/renderApp";
import { requestLog, server, testApiClient } from "../test/server";

const WALLET_LOST = "Can't reach the wallet service. Showing the last data received.";
const CONTROL_LOST = "Lost contact with the control API. Showing the last state received.";

/** The full app on /demo with fast demo polls and a mock control API on a fake clock. */
const renderConsole = ({ scenario = "normal" as const } = {}) => {
  const clock = { now: Date.parse("2026-12-08T10:00:00.000Z") };
  server.use(...createDemoHandlers({ now: () => clock.now }), ...createHandlers(createMockDb(), { scenario: () => scenario }));
  const router = createMemoryRouter(routes, { initialEntries: ["/demo"] });
  render(
    <AppProviders client={testApiClient(300)} intervals={{ runStatusMs: 60_000 }}>
      <DemoIntervalsContext.Provider value={{ statusMs: 25, liveMs: 25 }}>
        <RouterProvider router={router} />
      </DemoIntervalsContext.Provider>
    </AppProviders>,
  );
  return {
    advance: (ms: number) => {
      clock.now += ms;
    },
  };
};

const steps = () => within(screen.getByRole("list", { name: "Run phases" }));
const currentStep = () => steps().getAllByRole("listitem").find((item) => item.getAttribute("aria-current") === "step");
const expectCurrent = async (label: string) => waitFor(() => expect(currentStep()).toHaveTextContent(label), { timeout: 3000 });

describe("/demo in the shell", () => {
  test("header, the Demo nav entry, and no account needed", async () => {
    server.use(http.get("*/api/demo/status", () => HttpResponse.json(demoStatusFixture())));
    renderApp({ path: "/demo", activeAccountId: null });
    expect(screen.getByRole("heading", { level: 1, name: "Demo console" })).toBeInTheDocument();
    expect(screen.getByText("Run a failover live and compare it with the recorded evaluation run.")).toBeInTheDocument();
    const demoLinks = screen.getAllByRole("link", { name: "Demo" });
    expect(demoLinks[0]).toHaveAttribute("href", "/demo");
    expect(demoLinks[0]).toHaveAttribute("aria-current", "page");
    expect(await screen.findByText("No run in progress")).toBeInTheDocument();
  });

  test("connecting before X1 answers", () => {
    server.use(http.get("*/api/demo/status", () => new Promise<Response>(() => undefined)));
    renderApp({ path: "/demo" });
    expect(screen.getByText("Connecting to the control API")).toBeInTheDocument();
  });

  test("lost contact keeps the last state, never idle, and never raises the wallet's banner", async () => {
    let fail = false;
    server.use(
      http.get("*/api/demo/status", () => (fail ? HttpResponse.text("<html>challenge</html>", { status: 503 }) : HttpResponse.json(demoStatusFixture({ phase: "observing", run_id: "r-1" })))),
      http.get("*/api/demo/live", () => HttpResponse.json({ error: { code: "DEMO_NOT_RUNNING", message: "m", retryable: false, request_id: "r" } }, { status: 404 })),
    );
    renderApp({ path: "/demo" });
    await expectCurrent("Fault on");
    fail = true;
    expect(await screen.findByText(CONTROL_LOST, {}, { timeout: 3000 })).toBeInTheDocument();
    expect(currentStep()).toHaveTextContent("Fault on");
    expect(screen.queryByText("No run in progress")).toBeNull();
    expect(screen.queryByText(WALLET_LOST)).toBeNull();
  });
});

describe("the mock run, end to end (SCREENS 2.3)", () => {
  test("key, Start, warm-up, Inject fault, observing, the report, reset, idle", async () => {
    const { advance } = renderConsole();
    expect(await screen.findByText("No run in progress")).toBeInTheDocument();

    // A wrong key first, then the mock key.
    fireEvent.change(screen.getByLabelText("Demo key"), { target: { value: "wrong" } });
    fireEvent.click(screen.getByRole("button", { name: "Check key" }));
    expect(await screen.findByText("Key not accepted. Check it and try again.")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Demo key"), { target: { value: DEMO_MOCK_KEY } });
    fireEvent.click(screen.getByRole("button", { name: "Check key" }));
    expect(await screen.findByText("Key accepted")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("radio", { name: "Reactive" }));
    fireEvent.click(screen.getByRole("button", { name: "Start" }));
    await expectCurrent("Preparing");
    expect(screen.getByText("Phase: Preparing")).toHaveAttribute("aria-live", "polite");
    expect(screen.getByRole("radio", { name: "Reactive" })).toBeChecked();
    expect(screen.getByRole("radio", { name: "Reactive" })).toBeDisabled();

    advance(T.preparingMs);
    await expectCurrent("Warming up");
    await waitFor(() => expect(requestLog.some((entry) => entry.startsWith("GET /api/demo/live"))).toBe(true));
    expect(screen.getByRole("button", { name: "Inject fault" })).toBeDisabled();

    advance(T.warmingMs);
    await expectCurrent("Ready for fault");
    expect(await screen.findByText(/or the run stops by itself/)).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole("button", { name: "Inject fault" })).toBeEnabled());
    fireEvent.click(screen.getByRole("button", { name: "Inject fault" }));
    expect(await screen.findByText("Applying the fault. It reaches the primary in a few seconds.")).toBeInTheDocument();

    advance(T.injectDelayMs);
    await expectCurrent("Fault on");
    expect(await screen.findByText("Fault reached the primary")).toBeInTheDocument();

    advance(T.observingMs);
    await expectCurrent("Reporting");
    const report = await screen.findByRole("region", { name: "Report" });
    expect(within(report).getByRole("columnheader", { name: "This run (live estimate)" })).toBeInTheDocument();
    expect(within(report).getByText("Reactive, control plane logging only")).toBeInTheDocument();

    advance(T.reportingMs);
    await expectCurrent("Resetting");
    advance(T.resettingMs);
    expect(await screen.findByText("Completed", {}, { timeout: 3000 })).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Report" })).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole("button", { name: "Start" })).toBeEnabled());
    // Every POST went once.
    expect(requestLog.filter((entry) => entry.startsWith("POST /api/demo/"))).toEqual(["POST /api/demo/runs", "POST /api/demo/runs/current/fault"]);
  }, 20_000);
});

describe("during an evaluation run (run-active)", () => {
  const X1 = (entry: string) => entry === "GET /api/demo/status";
  const X2 = (entry: string) => entry.startsWith("GET /api/demo/live");
  const L1 = (entry: string) => entry === "GET /api/loadgen/status";

  test("X1 and X2 go out through the real useDemoQuery and no wallet read does", async () => {
    renderApp({
      path: "/demo",
      scenario: "run-active",
      intervals: { runStatusMs: 50 },
      overrides: [
        http.get("*/api/demo/status", () => HttpResponse.json(demoStatusFixture({ phase: "observing", run_id: "r-1" }))),
        http.get("*/api/demo/live", () => HttpResponse.json(liveFeedFixture("r-1", [liveSecondFixture(0)]))),
      ],
    });
    expect((await screen.findAllByText("An evaluation run is in progress.")).length).toBeGreaterThanOrEqual(1);
    await waitFor(
      () => {
        expect(requestLog.filter(X1).length).toBeGreaterThanOrEqual(2);
        expect(requestLog.filter(X2).length).toBeGreaterThanOrEqual(2);
        expect(requestLog.filter(L1).length).toBeGreaterThanOrEqual(2);
      },
      { timeout: 4000 },
    );
    // From the first render on: the shell's account, balance and notification reads never left.
    expect(requestLog.filter((entry) => !X1(entry) && !X2(entry) && !L1(entry))).toEqual([]);
  });
});
