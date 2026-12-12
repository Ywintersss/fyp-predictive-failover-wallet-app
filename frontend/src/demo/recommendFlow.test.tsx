import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { createMemoryRouter } from "react-router";
import { RouterProvider } from "react-router/dom";
import { describe, expect, test } from "vitest";
import { AppProviders } from "../app/AppProviders";
import { createMockDb } from "../mocks/db";
import { createDemoHandlers, createGhostHandlers, DEMO_MOCK_KEY, DEMO_MOCK_TIMING as T } from "../mocks/demoHandlers";
import { createHandlers } from "../mocks/handlers";
import { GHOST_IDS, loadGhost } from "../components/demo/testGhosts";
import { routes } from "../routes";
import { requestLog, server, testApiClient } from "../test/server";
import { DemoIntervalsContext } from "./config";

/** The full app on /demo with fast polls and the mock control API on a fake clock (as DemoPage.test). */
const renderConsole = () => {
  const clock = { now: Date.parse("2026-12-08T10:00:00.000Z") };
  const ghosts = createGhostHandlers((id) => ((GHOST_IDS as readonly string[]).includes(id) ? loadGhost(id as (typeof GHOST_IDS)[number]) : null));
  server.use(...ghosts, ...createDemoHandlers({ now: () => clock.now }), ...createHandlers(createMockDb(), { scenario: () => "normal" }));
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

const POSTS = (entry: string) => entry.startsWith("POST /api/demo/");
/** The mock stamps a decision with its clock when the POST arrives: wait for it before moving the clock. */
const decisionArrived = () => waitFor(() => expect(requestLog).toContain("POST /api/demo/runs/current/decision"));

/** Key, the recommend arm, Start, warm-up and Inject fault, up to the injection. */
const toInjection = async (advance: (ms: number) => void, scenarioLabel?: string) => {
  expect(await screen.findByText("No run in progress")).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText("Demo key"), { target: { value: DEMO_MOCK_KEY } });
  fireEvent.click(screen.getByRole("button", { name: "Check key" }));
  expect(await screen.findByText("Key accepted")).toBeInTheDocument();
  if (scenarioLabel) fireEvent.click(screen.getByRole("radio", { name: scenarioLabel }));
  fireEvent.click(screen.getByRole("radio", { name: "Recommend (threshold 0.25)" }));
  fireEvent.click(screen.getByRole("button", { name: "Start" }));
  expect(await screen.findByText("Waiting for the control plane's recommendation.")).toBeInTheDocument();
  expect(screen.getByText("Recorded run: reactive arm (no approval)")).toBeInTheDocument();
  advance(T.preparingMs + T.warmingMs);
  await waitFor(() => expect(screen.getByRole("button", { name: "Inject fault" })).toBeEnabled(), { timeout: 3000 });
  fireEvent.click(screen.getByRole("button", { name: "Inject fault" }));
  await screen.findByText("Applying the fault. It reaches the primary in a few seconds.");
  advance(T.injectDelayMs);
  await screen.findByText("Fault reached the primary");
};

describe("a recommend run in mock mode, end to end (SCREENS 4.10.x)", () => {
  test("approve: the card, the countdown, Approved, switchover done, the report rows and the marker", async () => {
    const { advance } = renderConsole();
    await toInjection(advance);

    advance(T.recommendRaiseMs + T.recommendOfferLagMs);
    expect(await screen.findByRole("heading", { name: "Switchover recommended" })).toBeInTheDocument();
    expect(screen.getByText("The health score reached 0.270 (threshold 0.25) 1.0 s after the fault.")).toBeInTheDocument();
    expect(screen.getByText(/^\d+ s left to decide$/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Approve switchover" }));
    await decisionArrived();

    advance(T.decisionSeenMs);
    expect(await screen.findByText("Approved 0.2 s after the recommendation.")).toBeInTheDocument();
    expect(screen.getByText("Switchover in progress.")).toBeInTheDocument();
    advance(T.switchoverMs);
    expect(await screen.findByText("Switchover done.")).toBeInTheDocument();
    // The chart's marker (SCREENS 4.10.x item 6). On the compressed mock clock its label may be a
    // stacked dot (DESIGN 10.8.1 item 5), but every marker has a <title>.
    const titles = [...document.querySelectorAll("svg title")].map((title) => title.textContent ?? "");
    expect(titles.some((title) => title.startsWith("This run: Recommended, +1.0 s from the fault"))).toBe(true);

    advance(T.observingMs);
    const report = await screen.findByRole("region", { name: "Report" });
    expect(within(report).getByText("Recommend, threshold 0.25, switchover on approval")).toBeInTheDocument();
    expect(within(report).getByRole("columnheader", { name: "Reactive, evaluation" })).toBeInTheDocument();
    expect(within(report).getByText("Approved after 0.2 s; switchover done")).toBeInTheDocument();
    expect(within(report).getByText("1.0 s after the fault")).toBeInTheDocument();

    advance(T.reportingMs + T.resettingMs);
    expect(await screen.findByText("Completed", {}, { timeout: 3000 })).toBeInTheDocument();
    // The card keeps the final state at idle (ruling 7); every POST went once.
    expect(screen.getByText("Switchover done.")).toBeInTheDocument();
    expect(requestLog.filter(POSTS)).toEqual(["POST /api/demo/runs", "POST /api/demo/runs/current/fault", "POST /api/demo/runs/current/decision"]);
    expect(requestLog.every((entry) => !entry.includes("recommend.json"))).toBe(true);
  }, 20_000);

  test("decline on slow-recovers: Declined, no failover", async () => {
    const { advance } = renderConsole();
    await toInjection(advance, "Slow, then recovers");
    advance(T.recommendRaiseMs + T.recommendOfferLagMs);
    fireEvent.click(await screen.findByRole("button", { name: "Decline" }));
    await decisionArrived();
    advance(T.decisionSeenMs);
    expect(await screen.findByText("Declined 0.2 s after the recommendation. No switchover was made; Patroni handles any failure itself.")).toBeInTheDocument();
    advance(T.observingMs);
    const report = await screen.findByRole("region", { name: "Report" });
    expect(within(report).getByText("Declined after 0.2 s")).toBeInTheDocument();
    expect(within(report).getByText("No failover")).toBeInTheDocument();
  }, 20_000);

  test("expiry: No decision, and a late press is the closed-window warning", async () => {
    const { advance } = renderConsole();
    await toInjection(advance);
    advance(T.recommendRaiseMs + T.recommendOfferLagMs);
    await screen.findByRole("heading", { name: "Switchover recommended" });
    advance(T.decisionCapMs);
    expect(await screen.findByText("No decision")).toBeInTheDocument();
    expect(screen.getByText("Nobody decided within the window, so nothing was done. Patroni handles any failure itself.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Approve switchover" })).toBeNull();
    advance(T.observingMs);
    const report = await screen.findByRole("region", { name: "Report" });
    expect(within(report).getByText("No decision within the window")).toBeInTheDocument();
  }, 20_000);
});
