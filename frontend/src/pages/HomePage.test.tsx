import { screen, within } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { expect, test, vi } from "vitest";
import { formatMoney } from "../lib/money";
import { currentMonthKl } from "../lib/months";
import { createMockDb } from "../mocks/db";
import { FIXTURE_IDS } from "../mocks/fixtures";
import { errorBody } from "../mocks/handlers";
import { renderApp } from "../test/renderApp";

// Testing Library collapses the non-breaking space Intl puts after "RM" into a normal space.
const shown = (value: string) => formatMoney(value).replace("\u00a0", " ");

test("Home shows the account, the balance, this month's totals and 5 recent rows", async () => {
  const db = createMockDb();
  const summary = db.summary(FIXTURE_IDS.aisyah, currentMonthKl(new Date()));
  if (!summary.ok) throw new Error("fixture summary failed");
  renderApp({ db });
  expect(screen.getByRole("heading", { level: 1, name: "Home" })).toBeInTheDocument();
  expect(await screen.findByText("Aisyah Rahman")).toBeInTheDocument();
  expect(await screen.findByText("RM 1,250.00")).toBeInTheDocument();
  const month = screen.getByRole("region", { name: "This month" });
  expect(await within(month).findByText(`+${shown(summary.body.money_in)}`)).toBeInTheDocument();
  expect(within(month).getByText(`-${shown(summary.body.money_out)}`)).toBeInTheDocument();
  const table = await screen.findByRole("table", { name: "Recent activity" });
  await within(table).findAllByRole("link");
  expect(within(table).getAllByRole("row")).toHaveLength(6);
  expect(screen.getByRole("link", { name: "See all activity" })).toHaveAttribute("href", "/activity");
  expect(screen.getByRole("link", { name: "Send money" })).toHaveAttribute("href", "/send");
  expect(screen.getByRole("link", { name: "Top up" })).toHaveAttribute("href", "/topup");
});

test("the month select offers the current month and the 5 before it", async () => {
  renderApp();
  const select = await screen.findByLabelText("Month");
  expect(within(select).getAllByRole("option")).toHaveLength(6);
});

test("an account with no history shows the empty state with a Top up link", async () => {
  renderApp({ activeAccountId: FIXTURE_IDS.hana });
  expect(await screen.findByText("No transactions yet. Top up to add money to this account.")).toBeInTheDocument();
  expect(await screen.findByText("RM 0.00")).toBeInTheDocument();
});

test("a failed Q2 with nothing known shows Balance unavailable", async () => {
  renderApp({ overrides: [http.get("*/api/query/accounts/:id", () => HttpResponse.json(errorBody("DB_UNAVAILABLE", "down"), { status: 503 }))] });
  expect(await screen.findByText("Balance unavailable")).toBeInTheDocument();
});

test("during a run the actions are disabled with the reason and nothing but L1 is requested", async () => {
  const { requests } = renderApp({ scenario: "run-active" });
  expect((await screen.findAllByText("Paused while an experiment run is in progress.")).length).toBeGreaterThan(0);
  expect(screen.getByRole("button", { name: "Send money" })).toBeDisabled();
  expect(screen.getByRole("button", { name: "Top up" })).toBeDisabled();
  expect(requests.every((entry) => entry === "GET /api/loadgen/status")).toBe(true);
});

test("a malformed balance hits the route error boundary and the shell stays usable (CC-040)", async () => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  const account = createMockDb().getAccount(FIXTURE_IDS.aisyah, "replica");
  renderApp({ overrides: [http.get("*/api/query/accounts/:id", () => HttpResponse.json({ ...account, balance: "12abc" }))] });
  expect(await screen.findByRole("heading", { name: "This page stopped working." })).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "Wallet" })).toBeInTheDocument();
  expect(screen.getAllByRole("link", { name: "Activity" })[0]).toBeInTheDocument();
});

test("after a malformed balance, a healthy API brings the balance back on the next route (review #1)", async () => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  const account = createMockDb().getAccount(FIXTURE_IDS.aisyah, "replica");
  let broken = true;
  const { router } = renderApp({
    overrides: [http.get("*/api/query/accounts/:id", () => (broken ? HttpResponse.json({ ...account, balance: "12abc" }) : undefined))],
  });
  expect(await screen.findByRole("heading", { name: "This page stopped working." })).toBeInTheDocument();
  broken = false;
  await router.navigate("/topup");
  expect(await screen.findByText("Balance RM 1,250.00")).toBeInTheDocument();
});
