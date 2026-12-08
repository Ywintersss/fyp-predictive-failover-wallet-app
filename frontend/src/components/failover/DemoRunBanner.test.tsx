import { screen, waitFor } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { describe, expect, test } from "vitest";
import { createConnectionStore } from "../../app/connection";
import { createQueryClient } from "../../lib/queryClient";
import { runRead } from "../../lib/reads";
import { errorBody } from "../../mocks/handlers";
import { renderApp } from "../../test/renderApp";
import { server, testApiClient } from "../../test/server";

const DEMO_TEXT = "A demo run is in progress. Transfers may fail or time out while the fault is on.";
const RUN_LOCK = /An experiment run is in progress/;
const LOST = "Can't reach the wallet service. Showing the last data received.";
const unavailable = () => HttpResponse.json(errorBody("DB_UNAVAILABLE", "down"), { status: 503 });

describe("the demo-run banner (SCREENS.md 3, DESIGN.md 10.7)", () => {
  test("shows while a demo run is in progress, with a link to the console", async () => {
    renderApp({ scenario: "demo-active" });
    expect(await screen.findByText(DEMO_TEXT)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Open the demo console" })).toHaveAttribute("href", "/demo");
  });

  test.each(["/activity", "/status", "/accounts/new"])("shows on %s too", async (path) => {
    renderApp({ scenario: "demo-active", path });
    expect(await screen.findByText(DEMO_TEXT)).toBeInTheDocument();
  });

  test("does not show on /demo", async () => {
    const { requests } = renderApp({ scenario: "demo-active", path: "/demo" });
    // Wait until L1 has answered and the shell's own reads have gone out, so the banner had its chance.
    await waitFor(() => expect(requests).toContain("GET /api/query/accounts?limit=50"));
    expect(screen.queryByText(DEMO_TEXT)).not.toBeInTheDocument();
  });

  test("does not show while idle", async () => {
    const { requests } = renderApp();
    await waitFor(() => expect(requests).toContain("GET /api/query/accounts?limit=50"));
    expect(screen.queryByText(DEMO_TEXT)).not.toBeInTheDocument();
  });

  test("never shows with the run-lock banner", async () => {
    renderApp({ scenario: "run-active" });
    expect(await screen.findByText(RUN_LOCK)).toBeInTheDocument();
    expect(screen.queryByText(DEMO_TEXT)).not.toBeInTheDocument();
  });

  test("sits above the connection-lost banner", async () => {
    renderApp({ scenario: "demo-active", overrides: [http.get("*/api/query/accounts", unavailable)] });
    const lost = await screen.findByText(LOST);
    const demo = await screen.findByText(DEMO_TEXT);
    expect(demo.compareDocumentPosition(lost) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});

describe("the connection-lost trigger and demo requests (SCREENS.md 3, ruling C3)", () => {
  const readDemoStatus = () => runRead({ method: "GET", path: "/api/demo/status" }, () => testApiClient(200).GET("/api/demo/status"));
  const readAccounts = () => runRead({ method: "GET", path: "/api/query/accounts" }, () => testApiClient(200).GET("/api/query/accounts"));

  test("a failing query with tracksConnection false does not raise connection-lost", async () => {
    server.use(http.get("*/api/demo/status", unavailable));
    const store = createConnectionStore();
    const client = createQueryClient(store.hooks);
    await expect(client.fetchQuery({ queryKey: ["demo-status"], queryFn: readDemoStatus, meta: { tracksConnection: false } })).rejects.toThrow();
    expect(store.isLost()).toBe(false);
  });

  test("a failing ordinary query still raises it", async () => {
    server.use(http.get("*/api/query/accounts", unavailable));
    const store = createConnectionStore();
    const client = createQueryClient(store.hooks);
    await expect(client.fetchQuery({ queryKey: ["accounts"], queryFn: readAccounts })).rejects.toThrow();
    expect(store.isLost()).toBe(true);
  });
});
