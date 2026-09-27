import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { expect, test, vi } from "vitest";
import { AppProviders } from "../app/AppProviders";
import { useFrozen } from "../app/runStatus";
import { runRequest, type Transaction } from "../lib/api";
import { createMockDb } from "../mocks/db";
import { FIXTURE_IDS } from "../mocks/fixtures";
import { createHandlers } from "../mocks/handlers";
import type { Scenario } from "../mocks/scenarios";
import { server, testApiClient } from "../test/server";
import { readAttempts } from "./sessionAttempts";
import { useMoneyRequest } from "./useMoneyRequest";

type Draft = { amount: string };
type Sent = { balance: string | null };

const setup = (scenario: Scenario = "normal") => {
  let current = scenario;
  const db = createMockDb();
  server.use(...createHandlers(db, { scenario: () => current, slowMs: 20 }));
  const client = testApiClient();
  const onSent = vi.fn();
  const submit = vi.fn((draft: Draft, id: string) =>
    runRequest({ method: "POST", path: "/api/transfers", transactionId: id, expectedId: id }, () =>
      client.POST("/api/transfers", { body: { id, from_account_id: FIXTURE_IDS.aisyah, to_account_id: FIXTURE_IDS.daniel, amount: draft.amount } }),
    ),
  );
  const wrapper = ({ children }: { children: ReactNode }) => (
    <AppProviders client={client} intervals={{ runStatusMs: 60_000, unreadMs: 60_000, statusMs: 60_000 }}>
      {children}
    </AppProviders>
  );
  const hook = renderHook(
    () => ({
      frozen: useFrozen(),
      money: useMoneyRequest<Draft, { from_balance_after: string }, Sent>({
        kind: "transfer",
        accountId: FIXTURE_IDS.aisyah,
        submit,
        toSent: (_draft, data) => ({ balance: data.from_balance_after }),
        fromTransaction: (_draft: Draft, _transaction: Transaction) => ({ balance: null }),
        describe: (draft) => ({ amount: draft.amount, counterpartyName: "Daniel Tan", counterpartyId: FIXTURE_IDS.daniel, reference: null }),
        onSent,
      }),
    }),
    { wrapper },
  );
  return { db, hook, submit, onSent, setScenario: (next: Scenario) => (current = next) };
};

// The hook refuses to send or check while frozen, so wait until L1 has answered once.
const ready = (hook: ReturnType<typeof setup>["hook"]) => waitFor(() => expect(hook.result.current.frozen).toBe(false));

test("a sent transfer reaches sent and calls onSent with the response", async () => {
  const { hook, onSent } = setup();
  await ready(hook);
  act(() => hook.result.current.money.review({ amount: "250.00" }));
  await act(() => hook.result.current.money.send());
  expect(hook.result.current.money.state).toMatchObject({ status: "sent", sent: { balance: "1000.0000" } });
  expect(onSent).toHaveBeenCalledWith({ balance: "1000.0000" });
});

test("a double click on Send sends one request", async () => {
  const { hook, submit } = setup();
  await ready(hook);
  act(() => hook.result.current.money.review({ amount: "250.00" }));
  await act(async () => {
    const first = hook.result.current.money.send();
    const second = hook.result.current.money.send();
    await Promise.all([first, second]);
  });
  expect(submit).toHaveBeenCalledTimes(1);
});

test("an unknown outcome is saved to the session list; a check that finds nothing marks it Not sent", async () => {
  const { hook, setScenario } = setup("network-error");
  await ready(hook);
  act(() => hook.result.current.money.review({ amount: "250.00" }));
  await act(() => hook.result.current.money.send());
  const { state } = hook.result.current.money;
  expect(state.status).toBe("unknown");
  expect(readAttempts(FIXTURE_IDS.aisyah)).toMatchObject([{ state: "unknown", amount: "250.00", counterpartyName: "Daniel Tan" }]);

  setScenario("normal");
  await act(() => hook.result.current.money.check());
  expect(hook.result.current.money.state).toMatchObject({ status: "not_sent", carriedId: state.status === "unknown" ? state.id : "" });
  expect(readAttempts(FIXTURE_IDS.aisyah)).toMatchObject([{ state: "not_sent" }]);
});

test("a check that finds the transaction resolves to sent and leaves the session list", async () => {
  const { db, hook, onSent, setScenario } = setup("network-error");
  await ready(hook);
  act(() => hook.result.current.money.review({ amount: "250.00" }));
  await act(() => hook.result.current.money.send());
  const { state } = hook.result.current.money;
  if (state.status !== "unknown") throw new Error("expected unknown");
  // The server committed after all: the connection dropped on the way back.
  db.transfer({ id: state.id, from_account_id: FIXTURE_IDS.aisyah, to_account_id: FIXTURE_IDS.daniel, amount: "250.00" });
  setScenario("normal");
  await act(() => hook.result.current.money.check());
  expect(hook.result.current.money.state.status).toBe("sent");
  expect(onSent).toHaveBeenCalledWith({ balance: null });
  expect(readAttempts(FIXTURE_IDS.aisyah)).toEqual([]);
});

test("a failed write is saved to the session list with its message", async () => {
  const { hook } = setup("db-unavailable");
  await ready(hook);
  act(() => hook.result.current.money.review({ amount: "250.00" }));
  await act(() => hook.result.current.money.send());
  expect(hook.result.current.money.state).toMatchObject({ status: "failed", failure: { title: "Transfer failed" } });
  expect(readAttempts(FIXTURE_IDS.aisyah)).toMatchObject([{ state: "failed", message: "Transfer failed. No money moved." }]);
});

test("a rejection goes back to the form and is not saved", async () => {
  const { hook } = setup();
  await ready(hook);
  act(() => hook.result.current.money.review({ amount: "99999.00" }));
  await act(() => hook.result.current.money.send());
  expect(hook.result.current.money.state).toMatchObject({ status: "rejected", rejection: { field: "amount" } });
  expect(readAttempts(FIXTURE_IDS.aisyah)).toEqual([]);
});
