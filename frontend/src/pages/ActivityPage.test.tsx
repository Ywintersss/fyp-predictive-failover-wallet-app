import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { http } from "msw";
import { expect, test } from "vitest";
import { FIXTURE_IDS } from "../mocks/fixtures";
import { readAttempts, upsertAttempt, type SessionAttempt } from "../outcome/sessionAttempts";
import { renderApp } from "../test/renderApp";

const SEEDED_ID = "00000000-0000-4000-8000-000000000001";
const MISSING_ID = "0f0e0d0c-0b0a-4908-8706-050403020100";

const attempt = (id: string, state: SessionAttempt["state"]): SessionAttempt => ({
  id,
  kind: "transfer",
  amount: "120.00",
  counterpartyName: "Daniel Tan",
  counterpartyId: FIXTURE_IDS.daniel,
  reference: null,
  state,
  message: state === "failed" ? "Transfer failed. No money moved." : "The service didn't confirm this request.",
  at: "2026-09-26T10:00:00.000Z",
});

const rowsIn = async (name: string) => {
  const table = await screen.findByRole("table", { name });
  await within(table).findAllByRole("link");
  return within(table).getAllByRole("row").length - 1;
};

test("history pages 20 rows at a time; Previous uses the cursor stack", async () => {
  renderApp({ path: "/activity" });
  expect(await rowsIn("All transactions")).toBe(20);
  fireEvent.click(screen.getByRole("button", { name: "Next" }));
  await waitFor(async () => expect(await rowsIn("All transactions")).toBe(4));
  expect(screen.getByRole("button", { name: "Next" })).toBeDisabled();
  fireEvent.click(screen.getByRole("button", { name: "Previous" }));
  await waitFor(async () => expect(await rowsIn("All transactions")).toBe(20));
  expect(screen.getByRole("button", { name: "Previous" })).toBeDisabled();
});

test("Money in shows received transfers and top-ups only, and changing tabs resets the pages", async () => {
  renderApp({ path: "/activity" });
  await rowsIn("All transactions");
  fireEvent.click(screen.getByRole("button", { name: "Next" }));
  fireEvent.click(screen.getByRole("tab", { name: "Money in" }));
  const table = await screen.findByRole("table", { name: "Money in" });
  await within(table).findAllByRole("link");
  expect(within(table).queryByText("Sent")).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Previous" })).toBeDisabled();
});

test("filtered tabs have their own empty messages", async () => {
  renderApp({ path: "/activity", activeAccountId: FIXTURE_IDS.hana });
  expect(await screen.findByText("No transactions yet")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("tab", { name: "Money out" }));
  expect(await screen.findByText("No money out yet")).toBeInTheDocument();
});

test("the session list shows failed and unknown attempts; Check status resolves them", async () => {
  upsertAttempt(FIXTURE_IDS.aisyah, attempt(MISSING_ID, "unknown"));
  upsertAttempt(FIXTURE_IDS.aisyah, attempt(SEEDED_ID, "unknown"));
  upsertAttempt(FIXTURE_IDS.aisyah, attempt("11111111-1111-4111-8111-111111111111", "failed"));
  renderApp({ path: "/activity" });
  const section = await screen.findByRole("region", { name: "This session" });
  expect(within(section).getAllByRole("listitem")).toHaveLength(3);
  expect(within(section).getAllByRole("button", { name: "Check status" })).toHaveLength(2);

  // Newest first: the failed attempt, then the seeded ID, then the missing ID.
  // The seeded ID exists on the primary: it was sent, so it leaves the list.
  // The list renders from sessionStorage at once; Check status waits for L1's first answer,
  // and the enabled button is a new element, so query the buttons after that.
  await waitFor(() => expect(within(section).getAllByRole("button", { name: "Check status" })[0]).toBeEnabled());
  const [seeded, missing] = within(section).getAllByRole("button", { name: "Check status" });
  fireEvent.click(seeded as HTMLElement);
  await waitFor(() => expect(readAttempts(FIXTURE_IDS.aisyah).some((item) => item.id === SEEDED_ID)).toBe(false));

  // The missing ID has no record: Not sent.
  fireEvent.click(missing as HTMLElement);
  expect(await within(section).findByText("Not sent")).toBeInTheDocument();
  expect(readAttempts(FIXTURE_IDS.aisyah).find((item) => item.id === MISSING_ID)?.state).toBe("not_sent");
});

test("search opens the receipt through Q4, exact IDs only", async () => {
  const { router } = renderApp({ path: "/activity" });
  const input = await screen.findByLabelText("Transaction ID");
  await rowsIn("All transactions");
  fireEvent.change(input, { target: { value: "3f2a9c" } });
  fireEvent.click(screen.getByRole("button", { name: "Open receipt" }));
  expect(await screen.findByText("Enter a full transaction ID.")).toBeInTheDocument();
  fireEvent.change(input, { target: { value: MISSING_ID } });
  fireEvent.click(screen.getByRole("button", { name: "Open receipt" }));
  expect(await screen.findByText("No transaction with that ID.")).toBeInTheDocument();
  fireEvent.change(input, { target: { value: SEEDED_ID } });
  fireEvent.click(screen.getByRole("button", { name: "Open receipt" }));
  await waitFor(() => expect(router.state.location.pathname).toBe(`/activity/${SEEDED_ID}`));
});

test("export is a plain link to Q6 with this month's dates, and checks the range", async () => {
  renderApp({ path: "/activity" });
  fireEvent.click(await screen.findByRole("button", { name: "Export CSV" }));
  const dialog = await screen.findByRole("dialog", { name: "Export CSV" });
  expect(within(dialog).getByText("Exports up to 10,000 rows. Narrow the dates if you need more.")).toBeInTheDocument();
  const link = within(dialog).getByRole("link", { name: "Download CSV" });
  expect(link.getAttribute("href")).toMatch(new RegExp(`^/api/query/accounts/${FIXTURE_IDS.aisyah}/export\\.csv\\?from=\\d{4}-\\d{2}-01&to=\\d{4}-\\d{2}-\\d{2}$`));
  fireEvent.change(within(dialog).getByLabelText("From"), { target: { value: "2030-01-01" } });
  expect(within(dialog).getByText("The end date must be on or after the start date.")).toBeInTheDocument();
  expect(within(dialog).queryByRole("link", { name: "Download CSV" })).not.toBeInTheDocument();
});

test("a run that starts with the export dialog open turns the Q6 link into a disabled button (CC-054)", async () => {
  const { setScenario } = renderApp({ path: "/activity", intervals: { runStatusMs: 50 } });
  fireEvent.click(await screen.findByRole("button", { name: "Export CSV" }));
  const dialog = await screen.findByRole("dialog", { name: "Export CSV" });
  expect(within(dialog).getByRole("link", { name: "Download CSV" })).toBeInTheDocument();
  setScenario("run-active");
  await waitFor(() => expect(within(dialog).queryByRole("link", { name: "Download CSV" })).not.toBeInTheDocument());
  expect(within(dialog).getByRole("button", { name: "Download CSV" })).toBeDisabled();
  expect(within(dialog).getByText("Paused while an experiment run is in progress.")).toBeInTheDocument();
});

test("during a run nothing but L1 is requested, and search and Check status are disabled", async () => {
  upsertAttempt(FIXTURE_IDS.aisyah, attempt(MISSING_ID, "unknown"));
  const { requests } = renderApp({ path: "/activity", scenario: "run-active" });
  expect(await screen.findByText(/An experiment run is in progress/)).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Open receipt" })).toBeDisabled();
  expect(screen.getByRole("button", { name: "Check status" })).toBeDisabled();
  expect(requests.every((entry) => entry === "GET /api/loadgen/status")).toBe(true);
});

test("Send again on a Not sent session entry reopens /send prefilled and reuses the same ID (review #2)", async () => {
  const ids: string[] = [];
  const recordIds = http.post("*/api/transfers", async ({ request }) => {
    const body: unknown = await request.clone().json();
    if (typeof body === "object" && body !== null && "id" in body) ids.push(String(body.id));
    return undefined;
  });
  const { router, setScenario } = renderApp({ path: "/send", overrides: [recordIds] });
  const picker = await screen.findByLabelText("Choose an account");
  await within(picker).findByRole("option", { name: /Daniel Tan/ });
  fireEvent.change(picker, { target: { value: FIXTURE_IDS.daniel } });
  await screen.findByText("Balance RM 1,250.00");
  fireEvent.change(screen.getByLabelText("Amount"), { target: { value: "250" } });
  fireEvent.click(screen.getByRole("button", { name: "Review" }));
  const dialog = await screen.findByRole("dialog", { name: "Review transfer" });
  setScenario("timeout");
  fireEvent.click(within(dialog).getByRole("button", { name: /^Send RM.250\.00$/ }));
  expect(await screen.findByText("Status unknown")).toBeInTheDocument();

  // The person leaves the form and resolves the attempt from the session list instead.
  setScenario("normal");
  await router.navigate("/activity");
  const section = await screen.findByRole("region", { name: "This session" });
  await waitFor(() => expect(within(section).getByRole("button", { name: "Check status" })).toBeEnabled());
  fireEvent.click(within(section).getByRole("button", { name: "Check status" }));
  fireEvent.click(await within(section).findByRole("button", { name: "Send again" }));

  await waitFor(() => expect(router.state.location.pathname).toBe("/send"));
  expect(await screen.findByText(/Sending to Daniel Tan/)).toBeInTheDocument();
  expect(screen.getByLabelText("Amount")).toHaveValue("250.00");
  await screen.findByText("Balance RM 1,250.00");
  fireEvent.click(screen.getByRole("button", { name: "Review" }));
  fireEvent.click(within(await screen.findByRole("dialog", { name: "Review transfer" })).getByRole("button", { name: /^Send RM.250\.00$/ }));
  expect(await screen.findByText("Transfer sent")).toBeInTheDocument();
  expect(ids).toHaveLength(2);
  expect(ids[1]).toBe(ids[0]);
  expect(readAttempts(FIXTURE_IDS.aisyah)).toEqual([]);
});

test("Top up again on a Not sent top-up reopens /topup prefilled and reuses its ID (review #2)", async () => {
  const TOPUP_ID = "8a2b3c4d-5e6f-4a70-9b81-c2d3e4f50617";
  const ids: string[] = [];
  const recordIds = http.post("*/api/topups", async ({ request }) => {
    const body: unknown = await request.clone().json();
    if (typeof body === "object" && body !== null && "id" in body) ids.push(String(body.id));
    return undefined;
  });
  upsertAttempt(FIXTURE_IDS.aisyah, { ...attempt(TOPUP_ID, "not_sent"), kind: "topup", amount: "500.00", counterpartyName: null, counterpartyId: null });
  const { router } = renderApp({ path: "/activity", overrides: [recordIds] });
  const section = await screen.findByRole("region", { name: "This session" });
  fireEvent.click(within(section).getByRole("button", { name: "Top up again" }));
  await waitFor(() => expect(router.state.location.pathname).toBe("/topup"));
  expect(await screen.findByLabelText("Amount")).toHaveValue("500.00");
  await screen.findByText("Balance RM 1,250.00");
  fireEvent.click(screen.getByRole("button", { name: "Review" }));
  fireEvent.click(within(await screen.findByRole("dialog", { name: "Review top-up" })).getByRole("button", { name: /^Add RM.500\.00$/ }));
  expect(await screen.findByText("Top-up added")).toBeInTheDocument();
  expect(ids).toEqual([TOPUP_ID]);
  expect(readAttempts(FIXTURE_IDS.aisyah)).toEqual([]);
});

test("a run that starts on page 2 disables Previous and Next and keeps the rows on screen (CC-066)", async () => {
  const { setScenario } = renderApp({ path: "/activity", intervals: { runStatusMs: 50 } });
  expect(await rowsIn("All transactions")).toBe(20);
  fireEvent.click(screen.getByRole("button", { name: "Next" }));
  await waitFor(async () => expect(await rowsIn("All transactions")).toBe(4));
  setScenario("run-active");
  expect(await screen.findByText(/An experiment run is in progress/)).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Previous" })).toBeDisabled();
  expect(screen.getByRole("button", { name: "Next" })).toBeDisabled();
  fireEvent.click(screen.getByRole("button", { name: "Previous" }));
  await new Promise((resolve) => setTimeout(resolve, 100));
  expect(await rowsIn("All transactions")).toBe(4);
});
