import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { expect, test } from "vitest";
import type { ReceiptLinkState } from "../app/receiptState";
import { createMockDb } from "../mocks/db";
import { FIXTURE_IDS } from "../mocks/fixtures";
import { NOT_SENT_MESSAGE } from "../outcome/messages";
import { readAttempts, upsertAttempt } from "../outcome/sessionAttempts";
import { renderApp } from "../test/renderApp";

const SEEDED_RECEIVED = "00000000-0000-4000-8000-000000000001";
const NEW_ID = "7f1c2b3a-4d5e-4f60-8a71-b2c3d4e5f607";
const CATCHING_UP = "This receipt isn't available yet. The records are still catching up.";
const L1 = "GET /api/loadgen/status";

const transferInto = (db: ReturnType<typeof createMockDb>) => {
  const result = db.transfer({ id: NEW_ID, from_account_id: FIXTURE_IDS.aisyah, to_account_id: FIXTURE_IDS.daniel, amount: "250.00", reference: "Rent" });
  if (!result.ok) throw new Error("setup transfer failed");
  return result.body;
};

test("a receipt from Q4 shows every field, signed for the active account", async () => {
  renderApp({ path: `/activity/${SEEDED_RECEIVED}` });
  expect(screen.getByRole("heading", { level: 1, name: "Receipt" })).toBeInTheDocument();
  expect(await screen.findByText("+RM 120.00")).toBeInTheDocument();
  expect(screen.getByText("Received")).toBeInTheDocument();
  expect(screen.getByText("Completed")).toBeInTheDocument();
  expect(screen.getByText("Daniel Tan")).toBeInTheDocument();
  expect(screen.getByText("Dinner")).toBeInTheDocument();
  expect(screen.getByText(SEEDED_RECEIVED)).toBeInTheDocument();
});

test("route state from the outcome screen is used without a request", async () => {
  const db = createMockDb();
  const body = transferInto(db);
  const state: ReceiptLinkState = {
    knownSent: true,
    receipt: { id: NEW_ID, kind: "transfer", from_account_id: FIXTURE_IDS.aisyah, from_name: "Aisyah Rahman", to_account_id: FIXTURE_IDS.daniel, to_name: "Daniel Tan", amount: body.amount, reference: "Rent", created_at: body.created_at },
  };
  const { requests } = renderApp({ path: `/activity/${NEW_ID}`, state, db });
  expect(await screen.findByText("-RM 250.00")).toBeInTheDocument();
  expect(requests.some((entry) => entry.includes("/transactions/"))).toBe(false);
});

test("a transaction known to be sent but missing from the replica says it is catching up", async () => {
  const db = createMockDb();
  db.setReplicaPaused(true);
  transferInto(db);
  const { setScenario } = renderApp({ path: `/activity/${NEW_ID}`, state: { knownSent: true }, db, scenario: "replica-lag" });
  expect(await screen.findByText(CATCHING_UP)).toBeInTheDocument();
  setScenario("normal");
  fireEvent.click(screen.getByRole("button", { name: "Check again" }));
  expect(await screen.findByText("-RM 250.00")).toBeInTheDocument();
});

test("an ID nobody knows was sent is simply not found", async () => {
  renderApp({ path: "/activity/0f0e0d0c-0b0a-4908-8706-050403020100" });
  expect(await screen.findByText("No transaction with that ID.")).toBeInTheDocument();
  expect(screen.queryByText(CATCHING_UP)).not.toBeInTheDocument();
});

test("a malformed ID is not found without any request", async () => {
  const { requests } = renderApp({ path: "/activity/not-an-id" });
  expect(await screen.findByText("No transaction with that ID.")).toBeInTheDocument();
  expect(requests.filter((entry) => entry !== L1).every((entry) => !entry.includes("/transactions/"))).toBe(true);
});

test("an unknown session attempt is looked up with T3 on the primary, never the replica", async () => {
  const db = createMockDb();
  db.setReplicaPaused(true);
  transferInto(db);
  upsertAttempt(FIXTURE_IDS.aisyah, {
    id: NEW_ID,
    kind: "transfer",
    amount: "250.00",
    counterpartyName: "Daniel Tan",
    counterpartyId: FIXTURE_IDS.daniel,
    reference: "Rent",
    state: "unknown",
    message: "m",
    at: "2026-09-26T10:00:00.000Z",
  });
  const { requests } = renderApp({ path: `/activity/${NEW_ID}`, db, scenario: "replica-lag" });
  const amount = await screen.findByText("-RM 250.00");
  expect(within(amount.closest("dl") as HTMLElement).getByText("Rent")).toBeInTheDocument();
  expect(requests).toContain(`GET /api/transactions/${NEW_ID}`);
  expect(requests).not.toContain(`GET /api/query/transactions/${NEW_ID}`);
});

const unknownAttempt = (): Parameters<typeof upsertAttempt>[1] => ({
  id: NEW_ID,
  kind: "transfer",
  amount: "250.00",
  counterpartyName: "Daniel Tan",
  counterpartyId: FIXTURE_IDS.daniel,
  reference: null,
  state: "unknown",
  message: "m",
  at: "2026-09-26T10:00:00.000Z",
});

test("a T3 404 for an unknown session attempt marks it Not sent, as Check status does (CC-065)", async () => {
  upsertAttempt(FIXTURE_IDS.aisyah, unknownAttempt());
  renderApp({ path: `/activity/${NEW_ID}` });
  await waitFor(() => expect(readAttempts(FIXTURE_IDS.aisyah)).toMatchObject([{ id: NEW_ID, state: "not_sent", message: NOT_SENT_MESSAGE.transfer }]));
  expect(await screen.findByText("No transaction with that ID.")).toBeInTheDocument();
});

test("a T3 failure other than 404 leaves the session attempt unknown (CC-065)", async () => {
  upsertAttempt(FIXTURE_IDS.aisyah, unknownAttempt());
  renderApp({ path: `/activity/${NEW_ID}`, scenario: "db-unavailable" });
  expect(await screen.findByText("Can't load this receipt")).toBeInTheDocument();
  expect(readAttempts(FIXTURE_IDS.aisyah)).toMatchObject([{ id: NEW_ID, state: "unknown" }]);
});
