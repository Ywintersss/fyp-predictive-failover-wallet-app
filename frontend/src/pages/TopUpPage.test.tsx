import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { expect, test } from "vitest";
import { createMockDb } from "../mocks/db";
import { FIXTURE_IDS } from "../mocks/fixtures";
import { renderApp } from "../test/renderApp";

const ADD = /^Add RM.500\.00$/;

const fillAndReview = async (amount = "500") => {
  // The balance arrives only after L1 has answered, so Review is enabled by then.
  await screen.findByText("Balance RM 1,250.00");
  fireEvent.change(screen.getByLabelText("Amount"), { target: { value: amount } });
  fireEvent.click(screen.getByRole("button", { name: "Review" }));
  return screen.findByRole("dialog", { name: "Review top-up" });
};

test("normal: review, add, then Top-up added with the new balance", async () => {
  const db = createMockDb();
  renderApp({ path: "/topup", db });
  const dialog = await fillAndReview();
  expect(within(dialog).getByText("Aisyah Rahman")).toBeInTheDocument();
  fireEvent.click(within(dialog).getByRole("button", { name: ADD }));
  expect(await screen.findByText("Top-up added")).toBeInTheDocument();
  expect(screen.getByText("New balance RM 1,750.00")).toBeInTheDocument();
  expect(db.getAccount(FIXTURE_IDS.aisyah, "primary")?.balance).toBe("1750.0000");
});

test("the RM 10,000.00 cap is checked before review", async () => {
  renderApp({ path: "/topup" });
  expect(await screen.findByText("Max RM 10,000.00 per top-up")).toBeInTheDocument();
  await screen.findByText("Balance RM 1,250.00");
  fireEvent.change(screen.getByLabelText("Amount"), { target: { value: "10000.01" } });
  fireEvent.click(screen.getByRole("button", { name: "Review" }));
  expect(await screen.findByText("Top-ups are limited to RM 10,000.00. Lower the amount.")).toBeInTheDocument();
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
});

test("slow: a loading state, then added", async () => {
  renderApp({ path: "/topup", scenario: "slow", slowMs: 150, timeoutMs: 1000 });
  fireEvent.click(within(await fillAndReview()).getByRole("button", { name: ADD }));
  expect(await screen.findByText(/^Adding RM.500\.00$/)).toBeInTheDocument();
  expect(await screen.findByText("Top-up added", {}, { timeout: 3000 })).toBeInTheDocument();
});

test("db-unavailable: Top-up failed, No money moved", async () => {
  renderApp({ path: "/topup", scenario: "db-unavailable" });
  fireEvent.click(within(await fillAndReview()).getByRole("button", { name: ADD }));
  expect(await screen.findByText("Top-up failed")).toBeInTheDocument();
  expect(screen.getByText("No money moved.")).toBeInTheDocument();
});

test("upstream-unavailable does not touch top-ups, which never call the Account Service (CC-026)", async () => {
  renderApp({ path: "/topup", scenario: "upstream-unavailable" });
  fireEvent.click(within(await fillAndReview()).getByRole("button", { name: ADD }));
  expect(await screen.findByText("Top-up added")).toBeInTheDocument();
});

test.each(["timeout", "network-error"] as const)("%s: Status unknown; a check that finds nothing offers Top up again", async (scenario) => {
  const { setScenario } = renderApp({ path: "/topup" });
  const dialog = await fillAndReview();
  setScenario(scenario);
  fireEvent.click(within(dialog).getByRole("button", { name: ADD }));
  expect(await screen.findByText("Status unknown")).toBeInTheDocument();
  setScenario("normal");
  fireEvent.click(screen.getByRole("button", { name: "Check status" }));
  expect(await screen.findByText("The service has no record of this top-up, so no money moved. You can top up again.")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Top up again" })).toBeInTheDocument();
});

test("a 409 on a carried top-up ID says the earlier attempt went through, and Check status shows what was added (CC-052)", async () => {
  const db = createMockDb();
  const ids: string[] = [];
  const recordIds = http.post("*/api/topups", async ({ request }) => {
    const body: unknown = await request.clone().json();
    if (typeof body === "object" && body !== null && "id" in body) ids.push(String(body.id));
    return undefined;
  });
  const { setScenario } = renderApp({ path: "/topup", db, overrides: [recordIds] });
  const dialog = await fillAndReview();
  setScenario("timeout");
  fireEvent.click(within(dialog).getByRole("button", { name: ADD }));
  expect(await screen.findByText("Status unknown")).toBeInTheDocument();
  setScenario("normal");
  fireEvent.click(screen.getByRole("button", { name: "Check status" }));
  expect(await screen.findByText("Not sent")).toBeInTheDocument();
  expect(db.topup({ id: ids[0] ?? "", account_id: FIXTURE_IDS.aisyah, amount: "500.00" })).toMatchObject({ ok: true });

  fireEvent.click(screen.getByRole("button", { name: "Edit details" }));
  fireEvent.change(screen.getByLabelText("Amount"), { target: { value: "600" } });
  fireEvent.click(screen.getByRole("button", { name: "Review" }));
  fireEvent.click(within(await screen.findByRole("dialog", { name: "Review top-up" })).getByRole("button", { name: /^Add RM.600\.00$/ }));
  expect(await screen.findByText("An earlier attempt with this ID went through after all, so this top-up was not added. Check status to see what was added.")).toBeInTheDocument();
  expect(ids[1]).toBe(ids[0]);
  fireEvent.click(screen.getByRole("button", { name: "Check status" }));
  expect(await screen.findByText("Top-up added")).toBeInTheDocument();
  // From T3, never from the edited form (RM 600.00).
  expect(screen.getByText(/^RM.500\.00 added\.$/)).toBeInTheDocument();
});

test("replica-lag: the balance keeps the value from the top-up response", async () => {
  renderApp({ path: "/topup", scenario: "replica-lag" });
  fireEvent.click(within(await fillAndReview()).getByRole("button", { name: ADD }));
  expect(await screen.findByText("New balance RM 1,750.00")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Top up again" }));
  await new Promise((resolve) => setTimeout(resolve, 150));
  expect(screen.getByText("Balance RM 1,750.00")).toBeInTheDocument();
});

test("run-active: Review is disabled with the reason and nothing but L1 is requested", async () => {
  const { requests } = renderApp({ path: "/topup", scenario: "run-active" });
  expect(await screen.findByText(/An experiment run is in progress/)).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Review" })).toBeDisabled();
  expect(requests.every((entry) => entry === "GET /api/loadgen/status")).toBe(true);
});

test("after Check status finds the top-up, a pre-write balance is never shown as the new balance (review #3)", async () => {
  const db = createMockDb();
  const commitThenDrop = http.post("*/api/topups", async ({ request }) => {
    db.topup(await request.json());
    return HttpResponse.error();
  });
  renderApp({ path: "/topup", db, scenario: "replica-lag", overrides: [commitThenDrop] });
  fireEvent.click(within(await fillAndReview()).getByRole("button", { name: ADD }));
  expect(await screen.findByText("Status unknown")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Check status" }));
  expect(await screen.findByText("Top-up added")).toBeInTheDocument();
  await new Promise((resolve) => setTimeout(resolve, 150));
  expect(screen.queryByText("New balance RM 1,250.00")).not.toBeInTheDocument();
  expect(screen.getByText("New balance unavailable.")).toBeInTheDocument();
});

test("when Top-up added replaces the form, focus moves to its heading (CC-067)", async () => {
  renderApp({ path: "/topup" });
  fireEvent.click(within(await fillAndReview()).getByRole("button", { name: ADD }));
  await screen.findByText("Top-up added");
  await waitFor(() => expect(document.activeElement).toHaveTextContent(/^Top-up added$/));
});
