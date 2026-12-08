import { http, HttpResponse } from "msw";
import { afterEach, describe, expect, test, vi } from "vitest";
import { server, testApiClient } from "../test/server";
import { createMockDb } from "./db";
import { FIXTURE_IDS } from "./fixtures";
import { createHandlers } from "./handlers";
import { readScenario, saveScenario, SCENARIO_STORAGE_KEY, SCENARIOS, type Scenario } from "./scenarios";

afterEach(() => vi.restoreAllMocks());

const accountPath = { params: { path: { account_id: FIXTURE_IDS.aisyah } } };
const transfer = (id = "7f1c2b3a-4d5e-4f60-8a71-b2c3d4e5f607") => ({
  body: { id, from_account_id: FIXTURE_IDS.aisyah, to_account_id: FIXTURE_IDS.daniel, amount: "100.00" },
});

const install = (initial: Scenario) => {
  let current = initial;
  const db = createMockDb();
  server.use(...createHandlers(db, { scenario: () => current, slowMs: 50 }));
  return { db, set: (next: Scenario) => (current = next) };
};

describe("scenario storage", () => {
  test("the nine scenarios are listed in SCREENS.md order", () => {
    expect(SCENARIOS).toEqual(["normal", "slow", "timeout", "db-unavailable", "upstream-unavailable", "network-error", "replica-lag", "run-active", "demo-active"]);
  });

  test("defaults to normal and remembers the choice in sessionStorage", () => {
    expect(readScenario()).toBe("normal");
    saveScenario("timeout");
    expect(window.sessionStorage.getItem(SCENARIO_STORAGE_KEY)).toBe("timeout");
    expect(readScenario()).toBe("timeout");
  });

  test("an unknown stored value falls back to normal with a warning", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    window.sessionStorage.setItem(SCENARIO_STORAGE_KEY, "chaos");
    expect(readScenario()).toBe("normal");
    expect(warn).toHaveBeenCalled();
  });
});

describe("scenario behaviour", () => {
  test("slow delays the answer but still answers", async () => {
    install("slow");
    const started = performance.now();
    const { response } = await testApiClient(1000).GET("/api/query/accounts/{account_id}", accountPath);
    expect(response.status).toBe(200);
    expect(performance.now() - started).toBeGreaterThanOrEqual(45);
  });

  test("timeout never answers, so the client's own timeout fires", async () => {
    install("timeout");
    await expect(testApiClient(100).GET("/api/query/accounts/{account_id}", accountPath)).rejects.toMatchObject({ name: "TimeoutError" });
  });

  test("network-error fails without an HTTP response", async () => {
    install("network-error");
    await expect(testApiClient().POST("/api/transfers", transfer())).rejects.toBeInstanceOf(TypeError);
  });

  test.each(["timeout", "network-error", "slow"] as const)("L1 is exempt from %s", async (scenario) => {
    install(scenario);
    const { data } = await testApiClient(100).GET("/api/loadgen/status");
    expect(data?.state).toBe("idle");
  });

  test("db-unavailable fails writes with 503 DB_UNAVAILABLE and leaves reads alone", async () => {
    const { db } = install("db-unavailable");
    const client = testApiClient();
    const write = await client.POST("/api/transfers", transfer());
    expect(write.response.status).toBe(503);
    expect(write.error?.error.code).toBe("DB_UNAVAILABLE");
    expect((await client.GET("/api/query/accounts/{account_id}", accountPath)).response.status).toBe(200);
    expect(db.getAccount(FIXTURE_IDS.aisyah, "primary")?.balance).toBe("1250.0000");
  });

  test("db-unavailable also fails A2 and T3, which read the primary (CC-055)", async () => {
    install("db-unavailable");
    const client = testApiClient();
    const account = await client.GET("/api/accounts/{account_id}", accountPath);
    expect(account.response.status).toBe(503);
    expect(account.error?.error.code).toBe("DB_UNAVAILABLE");
    const check = await client.GET("/api/transactions/{transaction_id}", { params: { path: { transaction_id: "00000000-0000-4000-8000-000000000001" } } });
    expect(check.response.status).toBe(503);
    expect(check.error?.error.code).toBe("DB_UNAVAILABLE");
  });

  test("upstream-unavailable fails transfers only", async () => {
    install("upstream-unavailable");
    const client = testApiClient();
    expect((await client.POST("/api/transfers", transfer())).error?.error.code).toBe("UPSTREAM_UNAVAILABLE");
    const topup = await client.POST("/api/topups", { body: { id: "8a2b3c4d-5e6f-4a70-9b81-c2d3e4f50617", account_id: FIXTURE_IDS.aisyah, amount: "10.00" } });
    expect(topup.response.status).toBe(201);
  });

  test("replica-lag serves the pre-write balance with an older updated_at, then catches up", async () => {
    const { set } = install("replica-lag");
    const client = testApiClient();
    const before = (await client.GET("/api/query/accounts/{account_id}", accountPath)).data;
    const write = await client.POST("/api/transfers", transfer());
    const lagging = (await client.GET("/api/query/accounts/{account_id}", accountPath)).data;
    expect(lagging?.balance).toBe("1250.0000");
    expect(lagging?.updated_at).toBe(before?.updated_at);
    expect((lagging?.updated_at ?? "") < (write.data?.updated_at ?? "")).toBe(true);
    set("normal");
    expect((await client.GET("/api/query/accounts/{account_id}", accountPath)).data?.balance).toBe("1150.0000");
  });

  test("run-active makes L1 report running with a run ID and end time", async () => {
    install("run-active");
    const { data } = await testApiClient().GET("/api/loadgen/status");
    expect(data).toMatchObject({ state: "running", run_id: expect.any(String), ends_at: expect.any(String) });
    // No mode, as an older Load Generator sends: the wallet must still freeze (D368).
    expect(data).not.toHaveProperty("mode");
  });

  test('demo-active makes L1 report running with mode "demo" (SCREENS.md 2.3)', async () => {
    install("demo-active");
    const { data } = await testApiClient().GET("/api/loadgen/status");
    expect(data).toMatchObject({ state: "running", mode: "demo", run_id: expect.any(String), ends_at: expect.any(String) });
  });

  test("a test can still override a single route", async () => {
    install("normal");
    server.use(http.get("*/api/loadgen/status", () => HttpResponse.json({ nope: true }, { status: 500 })));
    expect((await testApiClient().GET("/api/loadgen/status")).response.status).toBe(500);
  });
});
