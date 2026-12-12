import { screen, waitFor } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { describe, expect, test } from "vitest";
import { GHOST_IDS, loadGhost } from "../components/demo/testGhosts";
import { createGhostHandlers } from "../mocks/demoHandlers";
import { renderApp } from "../test/renderApp";
import { requestLog } from "../test/server";
import { comparedGhostId } from "./LiveChartCard";
import { demoStatusFixture } from "./testFixtures";

const ghosts = createGhostHandlers((id) => ((GHOST_IDS as readonly string[]).includes(id) ? loadGhost(id as (typeof GHOST_IDS)[number]) : null));
const GHOSTS = (entry: string) => entry.startsWith("GET /ghosts/");
const notRunning = () => HttpResponse.json({ error: { code: "DEMO_NOT_RUNNING", message: "m", retryable: false, request_id: "r" } }, { status: 404 });

describe("the recorded run for a recommend run (SCREENS 4.10.x item 4, D610)", () => {
  test("comparedGhostId: always the reactive run of the same scenario", () => {
    expect(comparedGhostId({ scenario: "slow-recovers", arm: "recommend" }, "other")).toBe("slow-recovers-reactive");
    expect(comparedGhostId({ scenario: "slow-recovers", arm: "recommend" }, "same")).toBe("slow-recovers-reactive");
    expect(comparedGhostId({ scenario: "slow-recovers", arm: "proactive" }, "other")).toBe("slow-recovers-reactive");
    expect(comparedGhostId({ scenario: "slow-recovers", arm: "proactive" }, "same")).toBe("slow-recovers-proactive");
  });

  test("the select is replaced by the fixed caption, and only the reactive file is read", async () => {
    const status = demoStatusFixture({ phase: "warming_up", run_id: "r-20261208T100000Z-ab12", arm: "recommend", scenario: "slow-then-crash", theta: 0.25 });
    renderApp({ path: "/demo", overrides: [...ghosts, http.get("*/api/demo/status", () => HttpResponse.json(status)), http.get("*/api/demo/live", notRunning)] });
    expect(await screen.findByText("Recorded run: reactive arm (no approval)")).toBeInTheDocument();
    expect(screen.queryByLabelText("Compare with")).toBeNull();
    await waitFor(() => expect(requestLog.filter(GHOSTS)).toContain("GET /ghosts/slow-then-crash-reactive.json"));
    expect(requestLog.filter(GHOSTS).every((entry) => !entry.includes("recommend"))).toBe(true);
  });
});
