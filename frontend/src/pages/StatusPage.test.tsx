import { screen, waitFor, within } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { expect, test } from "vitest";
import { errorBody } from "../mocks/handlers";
import { renderApp } from "../test/renderApp";
import { resetRequestLog } from "../test/server";

const S1 = (entry: string) => entry.startsWith("GET /api/status/");
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

test("one row per service with reachability and database role, and the Load Generator row", async () => {
  renderApp({ path: "/status" });
  expect(screen.getByRole("heading", { level: 1, name: "System status" })).toBeInTheDocument();
  const table = await screen.findByRole("table", { name: "Service health" });
  await within(table).findByText("Replica");
  for (const name of ["Account", "Transaction", "Query", "Notification"]) expect(within(table).getByText(name)).toBeInTheDocument();
  expect(within(table).getAllByText("Primary")).toHaveLength(3);
  // The column header also reads "Reachable", so count cells only.
  expect(within(table).getAllByRole("cell", { name: "Reachable" })).toHaveLength(4);
  const loadgen = screen.getByRole("region", { name: "Load Generator" });
  expect(within(loadgen).getByText("Idle")).toBeInTheDocument();
  expect(screen.getByText("Checks pause during evaluation runs and continue during demo runs. Use Grafana to watch a run.")).toBeInTheDocument();
});

test("a service that does not answer is unreachable with an unknown role", async () => {
  renderApp({ path: "/status", overrides: [http.get("*/api/status/query", () => HttpResponse.error())] });
  const table = await screen.findByRole("table", { name: "Service health" });
  await within(table).findByText("Unreachable");
  expect(within(table).getByText("Unknown")).toBeInTheDocument();
});

test("S1 polls on its interval and stops when the route is left", async () => {
  const { requests, router } = renderApp({ path: "/status", intervals: { statusMs: 50 } });
  await waitFor(() => expect(requests.filter(S1).length).toBeGreaterThanOrEqual(8));
  await router.navigate("/nowhere");
  // navigate() resolves before React unmounts the page, so one last tick can still start.
  // Wait for the page to be gone and for that tick to land, then watch four intervals.
  await screen.findByRole("heading", { name: "Page not found." });
  await sleep(100);
  resetRequestLog();
  await sleep(200);
  expect(requests.filter(S1)).toEqual([]);
});

test("during a run the Load Generator shows Running with the run ID, and S1 is not requested", async () => {
  const { requests } = renderApp({ path: "/status", scenario: "run-active", intervals: { statusMs: 50 } });
  const loadgen = await screen.findByRole("region", { name: "Load Generator" });
  expect(await within(loadgen).findByText("Running")).toBeInTheDocument();
  expect(within(loadgen).getByText("run-mock-001")).toBeInTheDocument();
  await sleep(200);
  expect(requests.filter(S1)).toEqual([]);
});

test("a Load Generator that cannot answer shows Unreachable", async () => {
  renderApp({ path: "/status", overrides: [http.get("*/api/loadgen/status", () => HttpResponse.json(errorBody("INTERNAL_ERROR", "x"), { status: 500 }))] });
  const loadgen = await screen.findByRole("region", { name: "Load Generator" });
  expect(await within(loadgen).findByText("Unreachable")).toBeInTheDocument();
});
