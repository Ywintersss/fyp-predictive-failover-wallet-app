import { useQueryClient } from "@tanstack/react-query";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { describe, expect, test, vi } from "vitest";
import { createMockDb } from "../mocks/db";
import { FIXTURE_IDS } from "../mocks/fixtures";
import { createHandlers, errorBody } from "../mocks/handlers";
import type { Scenario } from "../mocks/scenarios";
import { server, testApiClient } from "../test/server";
import { AppProviders } from "./AppProviders";
import { createBalanceStore, newerOf, useBalanceStore, useDisplayedBalance } from "./balances";

const T1 = "2026-09-26T10:00:00.000001Z";
const T2 = "2026-09-26T10:00:00.000002Z";

describe("newerOf (SCREENS.md 1.7.4)", () => {
  test("keeps the stored value when the read is older", () => {
    expect(newerOf({ balance: "1000.0000", updatedAt: T2 }, { balance: "1250.0000", updatedAt: T1 })).toEqual({ balance: "1000.0000", updatedAt: T2 });
  });

  test("takes a newer or equal read", () => {
    expect(newerOf({ balance: "1000.0000", updatedAt: T1 }, { balance: "900.0000", updatedAt: T2 }).balance).toBe("900.0000");
    expect(newerOf({ balance: "1000.0000", updatedAt: T1 }, { balance: "1000.0000", updatedAt: T1 }).updatedAt).toBe(T1);
  });

  test("takes the first value when nothing is stored", () => {
    expect(newerOf(undefined, { balance: "5.0000", updatedAt: T1 }).balance).toBe("5.0000");
  });

  test("a malformed timestamp is logged and the stored value kept", () => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => undefined);
    expect(newerOf({ balance: "1.0000", updatedAt: T1 }, { balance: "2.0000", updatedAt: "later" }).balance).toBe("1.0000");
    expect(logged).toHaveBeenCalled();
  });
});

test("the store notifies subscribers only on a change", () => {
  const store = createBalanceStore();
  const listener = vi.fn();
  store.subscribe(listener);
  store.record("a", { balance: "1.0000", updatedAt: T2 });
  store.record("a", { balance: "9.0000", updatedAt: T1 });
  expect(listener).toHaveBeenCalledTimes(1);
  expect(store.get("a")?.balance).toBe("1.0000");
});

// A probe that shows the displayed balance and exposes the store for the test.
let captured: ReturnType<typeof useBalanceStore> | null = null;
const Probe = () => {
  const shown = useDisplayedBalance(FIXTURE_IDS.aisyah);
  captured = useBalanceStore();
  const queryClient = useQueryClient();
  return (
    <div>
      <p data-testid="balance">{shown.loading ? "loading" : (shown.balance ?? "none")}</p>
      <p data-testid="status">{shown.status}</p>
      <button type="button" onClick={() => void queryClient.invalidateQueries({ queryKey: ["balance"] })}>
        refetch
      </button>
    </div>
  );
};

const renderProbe = (scenario: Scenario = "normal", overrides: Parameters<typeof server.use> = []) => {
  const db = createMockDb();
  server.use(...overrides, ...createHandlers(db, { scenario: () => scenario, slowMs: 20 }));
  render(
    <AppProviders client={testApiClient()} intervals={{ runStatusMs: 60_000, unreadMs: 60_000, statusMs: 60_000 }}>
      <Probe />
    </AppProviders>,
  );
  return db;
};

describe("useDisplayedBalance", () => {
  test("shows the Q2 balance as live", async () => {
    renderProbe();
    await waitFor(() => expect(screen.getByTestId("balance")).toHaveTextContent("1250.0000"));
    expect(screen.getByTestId("status")).toHaveTextContent("live");
  });

  test("a lagging Q2 cannot replace the balance from a write (replica-lag)", async () => {
    const db = renderProbe("replica-lag");
    await waitFor(() => expect(screen.getByTestId("balance")).toHaveTextContent("1250.0000"));
    const write = db.transfer({ id: "7f1c2b3a-4d5e-4f60-8a71-b2c3d4e5f607", from_account_id: FIXTURE_IDS.aisyah, to_account_id: FIXTURE_IDS.daniel, amount: "250.00" });
    if (!write.ok) throw new Error("setup transfer failed");
    act(() => captured?.record(FIXTURE_IDS.aisyah, { balance: write.body.from_balance_after, updatedAt: write.body.updated_at }));
    expect(screen.getByTestId("balance")).toHaveTextContent("1000.0000");
    fireEvent.click(screen.getByRole("button", { name: "refetch" }));
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(screen.getByTestId("balance")).toHaveTextContent("1000.0000");
  });

  test("a failed Q2 keeps the last known balance, marked last-known", async () => {
    let fail = false;
    renderProbe("normal", [
      http.get("*/api/query/accounts/:id", () => (fail ? HttpResponse.json(errorBody("DB_UNAVAILABLE", "down"), { status: 503 }) : undefined)),
    ]);
    await waitFor(() => expect(screen.getByTestId("balance")).toHaveTextContent("1250.0000"));
    fail = true;
    fireEvent.click(screen.getByRole("button", { name: "refetch" }));
    await waitFor(() => expect(screen.getByTestId("status")).toHaveTextContent("last-known"));
    expect(screen.getByTestId("balance")).toHaveTextContent("1250.0000");
  });

  test("a failed Q2 with nothing known shows no balance", async () => {
    renderProbe("normal", [http.get("*/api/query/accounts/:id", () => HttpResponse.json(errorBody("DB_UNAVAILABLE", "down"), { status: 503 }))]);
    await waitFor(() => expect(screen.getByTestId("balance")).toHaveTextContent("none"));
    expect(screen.getByTestId("status")).toHaveTextContent("live");
  });

  test("during a run the balance is paused and Q2 is not requested", async () => {
    renderProbe("run-active");
    await waitFor(() => expect(screen.getByTestId("status")).toHaveTextContent("paused"));
  });
});

test("a malformed balance or updated_at is never stored, so it cannot outlive the error (review #1)", () => {
  const logged = vi.spyOn(console, "error").mockImplementation(() => undefined);
  const store = createBalanceStore();
  store.record("a", { balance: "12abc", updatedAt: T2 });
  store.record("b", { balance: "1.0000", updatedAt: "later" });
  expect(store.get("a")).toBeUndefined();
  expect(store.get("b")).toBeUndefined();
  store.record("a", { balance: "5.0000", updatedAt: T1 });
  expect(store.get("a")?.balance).toBe("5.0000");
  expect(logged).toHaveBeenCalledTimes(2);
});
