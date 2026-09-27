import { fireEvent, screen, waitFor } from "@testing-library/react";
import { delay, http, HttpResponse } from "msw";
import { expect, test } from "vitest";
import { errorBody } from "../mocks/handlers";
import { renderApp } from "../test/renderApp";
import { resetRequestLog } from "../test/server";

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
  fireEvent.click(screen.getByRole("button", { name: "Find by ID" }));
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
