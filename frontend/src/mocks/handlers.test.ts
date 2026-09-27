import { expect, test } from "vitest";
import { server, testApiClient } from "../test/server";
import { createMockDb } from "./db";
import { FIXTURE_IDS } from "./fixtures";
import { createHandlers } from "./handlers";

const install = () => {
  const db = createMockDb();
  server.use(...createHandlers(db));
  return db;
};

test("Q2 returns the replica account through the typed client", async () => {
  install();
  const { data, response } = await testApiClient().GET("/api/query/accounts/{account_id}", { params: { path: { account_id: FIXTURE_IDS.aisyah } } });
  expect(response.status).toBe(200);
  expect(data?.balance).toBe("1250.0000");
});

test("T1 returns 201, then 200 for the same ID and payload", async () => {
  install();
  const body = { id: "7f1c2b3a-4d5e-4f60-8a71-b2c3d4e5f607", from_account_id: FIXTURE_IDS.aisyah, to_account_id: FIXTURE_IDS.daniel, amount: "50.00" };
  const client = testApiClient();
  expect((await client.POST("/api/transfers", { body })).response.status).toBe(201);
  const repeat = await client.POST("/api/transfers", { body });
  expect(repeat.response.status).toBe(200);
  expect(repeat.data?.id).toBe(body.id);
});

test("errors use the envelope", async () => {
  install();
  const { error, response } = await testApiClient().GET("/api/transactions/{transaction_id}", {
    params: { path: { transaction_id: "0f0e0d0c-0b0a-4908-8706-050403020100" } },
  });
  expect(response.status).toBe(404);
  expect(error?.error.code).toBe("TRANSACTION_NOT_FOUND");
});

test("Q3 honours the direction filter", async () => {
  install();
  const { data } = await testApiClient().GET("/api/query/accounts/{account_id}/transactions", {
    params: { path: { account_id: FIXTURE_IDS.aisyah }, query: { direction: "out", limit: 100 } },
  });
  expect(data?.items.every((row) => row.direction === "sent")).toBe(true);
});

test("L1 reports idle and S1 reports the database role", async () => {
  install();
  const client = testApiClient();
  expect((await client.GET("/api/loadgen/status")).data?.state).toBe("idle");
  const { data } = await client.GET("/api/status/{service}", { params: { path: { service: "query" } } });
  expect(data).toMatchObject({ service: "query", db_reachable: true, db_role: "replica" });
});

test("Q6 answers with CSV", async () => {
  install();
  const response = await fetch(`http://localhost/api/query/accounts/${FIXTURE_IDS.aisyah}/export.csv?from=2000-01-01&to=2100-12-31`);
  expect(response.headers.get("content-type")).toContain("text/csv");
  expect((await response.text()).split("\n")[0]).toBe("id,created_at,direction,counterparty_id,counterparty_name,amount,reference");
});
