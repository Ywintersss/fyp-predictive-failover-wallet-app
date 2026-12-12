import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { createMemoryRouter } from "react-router";
import { RouterProvider } from "react-router/dom";
import { describe, expect, test } from "vitest";
import { AppProviders } from "../app/AppProviders";
import { DemoIntervalsContext } from "../demo/config";
import { GHOST_IDS, loadGhost } from "../components/demo/testGhosts";
import { DEMO_ACCOUNTS } from "../demo/accounts";
import { demoStatusFixture, liveFeedFixture, liveSecondFixture, milestoneFixture, reportFixture } from "../demo/testFixtures";
import { createMockDb } from "../mocks/db";
import { createDemoHandlers, createGhostHandlers, DEMO_MOCK_KEY, DEMO_MOCK_TIMING as T } from "../mocks/demoHandlers";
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

/** X7 from the committed files, as Vite serves them from public/ghosts/. */
const ghosts = createGhostHandlers((id) => ((GHOST_IDS as readonly string[]).includes(id) ? loadGhost(id as (typeof GHOST_IDS)[number]) : null));
const GHOSTS = (entry: string) => entry.startsWith("GET /ghosts/");
const notRunning = () => HttpResponse.json({ error: { code: "DEMO_NOT_RUNNING", message: "m", retryable: false, request_id: "r" } }, { status: 404 });

describe("the live chart card", () => {
  test("Compare with: the other arm by default, then the same arm; each ghost is read once", async () => {
    renderApp({ path: "/demo", overrides: [...ghosts, http.get("*/api/demo/status", () => HttpResponse.json(demoStatusFixture()))] });
    expect(screen.getByRole("heading", { level: 2, name: "Transfers per second" })).toBeInTheDocument();
    const compare = screen.getByLabelText("Compare with");
    expect(compare).toHaveValue("other");
    expect(within(compare).getByRole("option", { name: "Reactive, recorded run (other arm)" })).toBeInTheDocument();
    await waitFor(() => expect(requestLog.filter(GHOSTS)).toEqual(["GET /ghosts/slow-then-crash-reactive.json"]));
    fireEvent.change(compare, { target: { value: "same" } });
    await waitFor(() => expect(requestLog.filter(GHOSTS)).toContain("GET /ghosts/slow-then-crash-proactive.json"));
    fireEvent.change(compare, { target: { value: "other" } });
    fireEvent.change(compare, { target: { value: "same" } });
    // Switching back reads the cache; the static files are never asked for twice.
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(requestLog.filter(GHOSTS)).toEqual(["GET /ghosts/slow-then-crash-reactive.json", "GET /ghosts/slow-then-crash-proactive.json"]);
  });

  test("before Start the recorded run follows this browser's scenario; during a run, X1's", async () => {
    let status = demoStatusFixture();
    renderApp({
      path: "/demo",
      overrides: [...ghosts, http.get("*/api/demo/status", () => HttpResponse.json(status)), http.get("*/api/demo/live", notRunning)],
    });
    await screen.findByText("No run in progress");
    fireEvent.click(screen.getByRole("radio", { name: "Slow, then recovers" }));
    await waitFor(() => expect(requestLog.filter(GHOSTS)).toContain("GET /ghosts/slow-recovers-reactive.json"));
    status = demoStatusFixture({ phase: "preparing", scenario: "slow-then-crash", arm: "reactive" });
    await waitFor(() => expect(requestLog.filter(GHOSTS)).toContain("GET /ghosts/slow-then-crash-proactive.json"), { timeout: 3000 });
    expect(screen.getByLabelText("Compare with")).toHaveTextContent("Proactive, recorded run (other arm)");
  });

  test("a recorded run that cannot be loaded says so, without the wallet's banner", async () => {
    renderApp({
      path: "/demo",
      overrides: [http.get("*/ghosts/:file", () => new HttpResponse("missing", { status: 404 })), http.get("*/api/demo/status", () => HttpResponse.json(demoStatusFixture()))],
    });
    expect(await screen.findByText("The recorded run could not be loaded. Reload the page to try again.")).toBeInTheDocument();
    expect(screen.queryByText(WALLET_LOST)).toBeNull();
  });
});

describe("the report's evaluation columns", () => {
  test("both arms' recorded runs fill their columns from the ghost files", async () => {
    const status = demoStatusFixture({ phase: "idle", run_id: "r-20261208T100000Z-ab12", end_reason: "completed", report: reportFixture() });
    renderApp({ path: "/demo", overrides: [...ghosts, http.get("*/api/demo/status", () => HttpResponse.json(status))] });
    const row = (await screen.findByRole("cell", { name: "Time to recovery" })).closest("tr") as HTMLElement;
    await waitFor(() => expect(row).toHaveTextContent("2.760 s, mean, n 3"));
    expect(row).toHaveTextContent("Recorded run a87c: 3.085 s");
    expect(row).toHaveTextContent("19.460 s, mean, n 5");
    expect(row).toHaveTextContent("Recorded run 038d: 19.277 s");
  });
});

describe("a recommend run on the page (R2 ruling 1)", () => {
  const recommendation = {
    raised_at: "2026-12-08T10:02:16.240Z",
    offered_at: "2026-12-08T10:02:17.000Z",
    score: 0.2731,
    theta: 0.25,
    deadline: "2099-12-08T10:02:32.000Z",
    state: "pending" as const,
    decided_at: null,
    switchover: null,
  };

  test("the recommendation card sits between the phase card and the live chart", async () => {
    const status = demoStatusFixture({ phase: "observing", run_id: "r-20261208T100000Z-ab12", arm: "recommend", scenario: "slow-then-crash", theta: 0.25, recommendation });
    renderApp({ path: "/demo", overrides: [...ghosts, http.get("*/api/demo/status", () => HttpResponse.json(status)), http.get("*/api/demo/live", notRunning)] });
    const card = await screen.findByRole("heading", { level: 2, name: "Switchover recommended" });
    const headings = screen.getAllByRole("heading", { level: 2 }).map((heading) => heading.textContent);
    const at = (name: string) => headings.indexOf(name);
    expect(card).toBeInTheDocument();
    expect(at("Switchover recommended")).toBe(at("Transfers per second") - 1);
    expect(screen.getByRole("list", { name: "Run phases" }).compareDocumentPosition(card) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  test("a recommend report reads the reactive ghost of its scenario, never a recommend file", async () => {
    const report = reportFixture({ arm: "recommend", recommendation: { ...recommendation, state: "declined", decided_at: "2026-12-08T10:02:19.000Z" } });
    const status = demoStatusFixture({ phase: "idle", run_id: "r-20261208T100000Z-ab12", arm: "recommend", scenario: "slow-then-crash", end_reason: "completed", report });
    renderApp({ path: "/demo", overrides: [...ghosts, http.get("*/api/demo/status", () => HttpResponse.json(status))] });
    const row = (await screen.findByRole("cell", { name: "Time to recovery" })).closest("tr") as HTMLElement;
    await waitFor(() => expect(row).toHaveTextContent("19.460 s, mean, n 5"));
    expect(requestLog.filter(GHOSTS).every((entry) => !entry.includes("recommend"))).toBe(true);
  });
});

describe("recent requests", () => {
  test("X2's samples for X1's run, newest first, in the Latest 20 table", async () => {
    const samples = [
      { t_s: 12, op: "transfer" as const, outcome: "timeout" as const, latency_ms: 2000 },
      { t_s: 11, op: "balance_read" as const, outcome: "ack" as const, latency_ms: 8.4 },
    ];
    renderApp({
      path: "/demo",
      overrides: [
        ...ghosts,
        http.get("*/api/demo/status", () =>
          HttpResponse.json(demoStatusFixture({ phase: "warming_up", run_id: "r-1", milestones: [milestoneFixture("load_started", "2026-12-08T10:00:00.000Z")] })),
        ),
        http.get("*/api/demo/live", () => HttpResponse.json(liveFeedFixture("r-1", [liveSecondFixture(11), liveSecondFixture(12)], { samples }))),
      ],
    });
    expect(screen.getByRole("heading", { level: 2, name: "Recent requests" })).toBeInTheDocument();
    const table = screen.getByRole("table", { name: "Latest 20 requests from the Load Generator" });
    await waitFor(() => expect(within(table).getAllByRole("row")).toHaveLength(3), { timeout: 3000 });
    const rows = within(table).getAllByRole("row").slice(1);
    expect(rows[0]).toHaveTextContent("Timed out");
    expect(rows[1]).toHaveTextContent("Balance read");
  });

  test("in preparing (run_id null) the last run's samples are not shown", async () => {
    let status = demoStatusFixture({ phase: "reporting", run_id: "r-1" });
    renderApp({
      path: "/demo",
      overrides: [
        ...ghosts,
        http.get("*/api/demo/status", () => HttpResponse.json(status)),
        http.get("*/api/demo/live", () => HttpResponse.json(liveFeedFixture("r-1", [liveSecondFixture(3)], { samples: [{ t_s: 3, op: "transfer", outcome: "ack", latency_ms: 5 }] }))),
      ],
    });
    const table = screen.getByRole("table", { name: "Latest 20 requests from the Load Generator" });
    await waitFor(() => expect(within(table).getByText("Acknowledged")).toBeInTheDocument(), { timeout: 3000 });
    status = demoStatusFixture({ phase: "preparing", run_id: null });
    await waitFor(() => expect(within(table).queryByText("Acknowledged")).toBeNull(), { timeout: 3000 });
    expect(within(table).getByText("No requests yet.")).toBeInTheDocument();
  });
});

describe("the lane on the page", () => {
  test("Your transfers offers Account 998, 999 and 1000 from demo/accounts.ts", async () => {
    renderApp({ path: "/demo", activeAccountId: null, overrides: [...ghosts, http.get("*/api/demo/status", () => HttpResponse.json(demoStatusFixture()))] });
    const from = await screen.findByLabelText("Your account");
    expect(within(from).getAllByRole("option").map((option) => option.textContent)).toEqual(DEMO_ACCOUNTS.map((account) => account.label));
    expect(within(screen.getByLabelText("Send to")).getAllByRole("option").map((option) => option.textContent)).toEqual(["Account 999", "Account 1000"]);
  });
});
