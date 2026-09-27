import { screen } from "@testing-library/react";
import { expect, test } from "vitest";
import { FIXTURE_IDS } from "../mocks/fixtures";
import { upsertAttempt } from "../outcome/sessionAttempts";
import { renderApp } from "./renderApp";

const L1 = "GET /api/loadgen/status";
const SEEDED_ID = "00000000-0000-4000-8000-000000000001";
const ROUTES = ["/", "/send", "/topup", "/activity", `/activity/${SEEDED_ID}`, "/notifications", "/accounts/new", "/status", "/nowhere"];

test.each(ROUTES)("read freeze on %s: while L1 reports running, nothing but L1 is requested (SCREENS.md 1.6)", async (path) => {
  // An unknown attempt puts a Check status button on /activity, the most tempting request of all.
  upsertAttempt(FIXTURE_IDS.aisyah, {
    id: "0f0e0d0c-0b0a-4908-8706-050403020100",
    kind: "transfer",
    amount: "10.00",
    counterpartyName: "Daniel Tan",
    counterpartyId: FIXTURE_IDS.daniel,
    reference: null,
    state: "unknown",
    message: "m",
    at: "2026-09-26T10:00:00.000Z",
  });
  const { requests } = renderApp({ path, scenario: "run-active", intervals: { runStatusMs: 40, unreadMs: 40, statusMs: 40 } });
  expect(await screen.findByText(/An experiment run is in progress/)).toBeInTheDocument();
  await new Promise((resolve) => setTimeout(resolve, 250));
  expect(requests.filter((entry) => entry === L1).length).toBeGreaterThanOrEqual(3);
  expect(requests.filter((entry) => entry !== L1)).toEqual([]);
});
