import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { expect, test, vi } from "vitest";
import { createMockDb } from "../mocks/db";
import { FIXTURE_IDS } from "../mocks/fixtures";
import { errorBody } from "../mocks/handlers";
import { readAttempts } from "../outcome/sessionAttempts";
import { renderApp } from "../test/renderApp";

const L1 = "GET /api/loadgen/status";
const SEND = /^Send RM.250\.00$/;

/** Records the ID of every T1 request, then lets the mock API answer it. */
const recordTransferIds = (ids: string[]) =>
  http.post("*/api/transfers", async ({ request }) => {
    const body: unknown = await request.clone().json();
    if (typeof body === "object" && body !== null && "id" in body) ids.push(String(body.id));
    return undefined;
  });

const chooseDaniel = async () => {
  const picker = await screen.findByLabelText("Choose an account");
  await within(picker).findByRole("option", { name: /Daniel Tan/ });
  fireEvent.change(picker, { target: { value: FIXTURE_IDS.daniel } });
};

const fillAndReview = async (amount = "250") => {
  await chooseDaniel();
  await screen.findByText("Balance RM 1,250.00");
  fireEvent.change(screen.getByLabelText("Amount"), { target: { value: amount } });
  fireEvent.click(screen.getByRole("button", { name: "Review" }));
  return screen.findByRole("dialog", { name: "Review transfer" });
};

test("normal: review, send, then Transfer sent with the new balance and a receipt link", async () => {
  const db = createMockDb();
  renderApp({ path: "/send", db });
  const dialog = await fillAndReview();
  expect(within(dialog).getByText("Daniel Tan")).toBeInTheDocument();
  expect(within(dialog).getByText("RM 250.00")).toBeInTheDocument();
  fireEvent.click(within(dialog).getByRole("button", { name: SEND }));
  expect(await screen.findByText("Transfer sent")).toBeInTheDocument();
  expect(screen.getByText("New balance RM 1,000.00")).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "View receipt" }).getAttribute("href")).toMatch(/^\/activity\/[0-9a-f-]{36}$/);
  expect(db.getAccount(FIXTURE_IDS.aisyah, "primary")?.balance).toBe("1000.0000");
});

test("client checks run before review, and nothing is sent", async () => {
  const { requests } = renderApp({ path: "/send" });
  await screen.findByText("Balance RM 1,250.00");
  fireEvent.click(screen.getByRole("button", { name: "Review" }));
  expect(await screen.findByText("Choose who to send money to.")).toBeInTheDocument();
  expect(screen.getByText("Enter an amount.")).toBeInTheDocument();
  await chooseDaniel();
  fireEvent.change(screen.getByLabelText("Amount"), { target: { value: "1250.01" } });
  fireEvent.click(screen.getByRole("button", { name: "Review" }));
  expect(await screen.findByText("Not enough money in this account. Lower the amount or top up first.")).toBeInTheDocument();
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  expect(requests.some((entry) => entry.startsWith("POST"))).toBe(false);
});

test("recent recipients are chips; the active account is excluded from the picker", async () => {
  renderApp({ path: "/send" });
  fireEvent.click(await screen.findByRole("button", { name: "Mei Ling Wong" }));
  expect(screen.getByRole("button", { name: "Mei Ling Wong" })).toHaveAttribute("aria-pressed", "true");
  expect(screen.getByText(/Sending to Mei Ling Wong/)).toBeInTheDocument();
  const picker = screen.getByLabelText("Choose an account");
  await within(picker).findByRole("option", { name: /Daniel Tan/ });
  expect(within(picker).queryByRole("option", { name: /Aisyah Rahman/ })).not.toBeInTheDocument();
});

test("a pasted ID is checked with A2 on blur", async () => {
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
  renderApp({ path: "/send" });
  await screen.findByText("Balance RM 1,250.00");
  const input = screen.getByLabelText("Account ID or name");
  fireEvent.change(input, { target: { value: "0f0e0d0c-0b0a-4908-8706-050403020100" } });
  fireEvent.blur(input);
  expect(await screen.findByText("No account with that ID. Check the ID and try again.")).toBeInTheDocument();
  fireEvent.change(input, { target: { value: FIXTURE_IDS.aisyah } });
  fireEvent.blur(input);
  expect(await screen.findByText("You can't send money to the account it comes from. Choose another recipient.")).toBeInTheDocument();
  fireEvent.change(input, { target: { value: FIXTURE_IDS.ravi } });
  fireEvent.blur(input);
  expect(await screen.findByText(/Sending to Ravi Kumar/)).toBeInTheDocument();
});

test("a name is searched with Q1 q on blur; one match becomes the recipient", async () => {
  renderApp({ path: "/send" });
  await screen.findByText("Balance RM 1,250.00");
  const input = screen.getByLabelText("Account ID or name");
  fireEvent.change(input, { target: { value: "nobody here" } });
  fireEvent.blur(input);
  expect(await screen.findByText("No account matches that name or ID.")).toBeInTheDocument();
  fireEvent.change(input, { target: { value: " RAVI " } });
  fireEvent.blur(input);
  expect(await screen.findByText(/Sending to Ravi Kumar/)).toBeInTheDocument();
});

test("several name matches are listed to pick from, without the sending account", async () => {
  renderApp({ path: "/send" });
  await screen.findByText("Balance RM 1,250.00");
  const input = screen.getByLabelText("Account ID or name");
  // "an" matches Aisyah Rahman (the sender, left out), Daniel Tan and Nur Hana.
  fireEvent.change(input, { target: { value: "an" } });
  fireEvent.blur(input);
  const group = await screen.findByRole("group", { name: "Matching accounts" });
  expect(within(group).queryByRole("button", { name: /Aisyah Rahman/ })).not.toBeInTheDocument();
  fireEvent.click(within(group).getByRole("button", { name: /Nur Hana/ }));
  expect(await screen.findByText(/Sending to Nur Hana/)).toBeInTheDocument();
  expect(screen.queryByRole("group", { name: "Matching accounts" })).not.toBeInTheDocument();
});

test("slow: a pasted-ID lookup never replaces a recipient chosen after it began (CC-064)", async () => {
  renderApp({ path: "/send", scenario: "slow", slowMs: 300, timeoutMs: 2000 });
  await screen.findByText("Balance RM 1,250.00", {}, { timeout: 2000 });
  const input = screen.getByLabelText("Account ID or name");
  fireEvent.change(input, { target: { value: FIXTURE_IDS.ravi } });
  fireEvent.blur(input);
  // The A2 lookup for Ravi is still in flight when the person picks Daniel.
  await chooseDaniel();
  expect(await screen.findByText(/Sending to Daniel Tan/)).toBeInTheDocument();
  await new Promise((resolve) => setTimeout(resolve, 500));
  expect(screen.getByText(/Sending to Daniel Tan/)).toBeInTheDocument();
  expect(screen.queryByText(/Sending to Ravi Kumar/)).not.toBeInTheDocument();
});

test("only the latest pasted-ID lookup counts, even when an older one answers last (CC-064)", async () => {
  // Ravi's lookup is slow; Mei Ling's, requested later, answers first.
  const slowRavi = http.get(`*/api/accounts/${FIXTURE_IDS.ravi}`, async () => {
    await new Promise((resolve) => setTimeout(resolve, 300));
    return undefined;
  });
  renderApp({ path: "/send", timeoutMs: 2000, overrides: [slowRavi] });
  await screen.findByText("Balance RM 1,250.00");
  const input = screen.getByLabelText("Account ID or name");
  fireEvent.change(input, { target: { value: FIXTURE_IDS.ravi } });
  fireEvent.blur(input);
  fireEvent.change(input, { target: { value: FIXTURE_IDS.mei } });
  fireEvent.blur(input);
  expect(await screen.findByText(/Sending to Mei Ling Wong/)).toBeInTheDocument();
  await new Promise((resolve) => setTimeout(resolve, 500));
  expect(screen.getByText(/Sending to Mei Ling Wong/)).toBeInTheDocument();
});

test("a server rejection lands on the field and the form stays", async () => {
  renderApp({
    path: "/send",
    overrides: [http.post("*/api/transfers", () => HttpResponse.json(errorBody("INSUFFICIENT_FUNDS", "no"), { status: 422 }))],
  });
  fireEvent.click(within(await fillAndReview()).getByRole("button", { name: SEND }));
  expect(await screen.findByText("Not enough money in this account. Lower the amount or top up first.")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Review" })).toBeInTheDocument();
  expect(readAttempts(FIXTURE_IDS.aisyah)).toEqual([]);
});

test("slow: a loading state, then sent", async () => {
  renderApp({ path: "/send", scenario: "slow", slowMs: 150, timeoutMs: 1000 });
  fireEvent.click(within(await fillAndReview()).getByRole("button", { name: SEND }));
  expect(await screen.findByText(/^Sending RM.250\.00$/)).toBeInTheDocument();
  expect(await screen.findByText("Transfer sent", {}, { timeout: 3000 })).toBeInTheDocument();
});

test("timeout: Status unknown, then Check status finds nothing, then Send again reuses the same ID", async () => {
  const ids: string[] = [];
  const { setScenario } = renderApp({ path: "/send", overrides: [recordTransferIds(ids)] });
  const dialog = await fillAndReview();
  setScenario("timeout");
  fireEvent.click(within(dialog).getByRole("button", { name: SEND }));
  expect(await screen.findByText("Status unknown")).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Send again" })).not.toBeInTheDocument();
  expect(readAttempts(FIXTURE_IDS.aisyah)).toMatchObject([{ state: "unknown" }]);

  setScenario("normal");
  fireEvent.click(screen.getByRole("button", { name: "Check status" }));
  expect(await screen.findByText("Not sent")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Send again" }));
  fireEvent.click(within(await screen.findByRole("dialog", { name: "Review transfer" })).getByRole("button", { name: SEND }));
  expect(await screen.findByText("Transfer sent")).toBeInTheDocument();
  expect(ids).toHaveLength(2);
  expect(ids[1]).toBe(ids[0]);
  expect(readAttempts(FIXTURE_IDS.aisyah)).toEqual([]);
});

test("a 409 on a carried ID is unknown titled Not sent, and Check status shows what T3 says was paid (CC-052, CC-061)", async () => {
  const db = createMockDb();
  const ids: string[] = [];
  const { setScenario } = renderApp({ path: "/send", db, slowMs: 150, overrides: [recordTransferIds(ids)] });
  const dialog = await fillAndReview();
  setScenario("timeout");
  fireEvent.click(within(dialog).getByRole("button", { name: SEND }));
  expect(await screen.findByText("Status unknown")).toBeInTheDocument();
  setScenario("normal");
  fireEvent.click(screen.getByRole("button", { name: "Check status" }));
  expect(await screen.findByText("Not sent")).toBeInTheDocument();

  // The first attempt commits late, with its original details.
  const first = ids[0] ?? "";
  expect(db.transfer({ id: first, from_account_id: FIXTURE_IDS.aisyah, to_account_id: FIXTURE_IDS.daniel, amount: "250.00", reference: null })).toMatchObject({ ok: true });

  // The person edits the amount and resends: same ID, different payload, so 409.
  fireEvent.click(screen.getByRole("button", { name: "Edit details" }));
  fireEvent.change(screen.getByLabelText("Amount"), { target: { value: "300" } });
  fireEvent.click(screen.getByRole("button", { name: "Review" }));
  fireEvent.click(within(await screen.findByRole("dialog", { name: "Review transfer" })).getByRole("button", { name: /^Send RM.300\.00$/ }));
  expect(await screen.findByText("An earlier attempt with this ID went through after all, so this one was not sent. Check status to see what was paid.")).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Start a new transfer" })).not.toBeInTheDocument();
  expect(screen.queryByText("Status unknown")).not.toBeInTheDocument();
  expect(ids[1]).toBe(first);
  expect(readAttempts(FIXTURE_IDS.aisyah)).toMatchObject([{ id: first, state: "unknown" }]);

  // While T3 is in flight the panel keeps its title: no "Status unknown" flash.
  setScenario("slow");
  fireEvent.click(screen.getByRole("button", { name: "Check status" }));
  await new Promise((resolve) => setTimeout(resolve, 50));
  expect(screen.getByText("Not sent")).toBeInTheDocument();
  expect(screen.queryByText("Status unknown")).not.toBeInTheDocument();
  expect(await screen.findByText("Transfer sent")).toBeInTheDocument();
  // The amount comes from T3, never from the edited form (RM 300.00).
  expect(screen.getByText(/^RM.250\.00 to Daniel Tan\.$/)).toBeInTheDocument();
  expect(readAttempts(FIXTURE_IDS.aisyah)).toEqual([]);
});

test("a 409 on an ID that was never carried keeps the Start a new transfer copy", async () => {
  const conflict = http.post("*/api/transfers", () => HttpResponse.json(errorBody("IDEMPOTENCY_CONFLICT", "x"), { status: 409 }));
  renderApp({ path: "/send", overrides: [conflict] });
  fireEvent.click(within(await fillAndReview()).getByRole("button", { name: SEND }));
  expect(await screen.findByText("This transfer ID was already used for a different payment. Start a new transfer.")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Start a new transfer" })).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Check status" })).not.toBeInTheDocument();
});

test("db-unavailable: Check status stays unknown while the primary is down (SCREENS.md 2.1.4, CC-055)", async () => {
  const { setScenario } = renderApp({ path: "/send" });
  const dialog = await fillAndReview();
  setScenario("timeout");
  fireEvent.click(within(dialog).getByRole("button", { name: SEND }));
  expect(await screen.findByText("Status unknown")).toBeInTheDocument();
  setScenario("db-unavailable");
  fireEvent.click(screen.getByRole("button", { name: "Check status" }));
  expect(await screen.findByText("Still can't reach the service. Check again in a moment.")).toBeInTheDocument();
  expect(screen.queryByText("Not sent")).not.toBeInTheDocument();
  expect(readAttempts(FIXTURE_IDS.aisyah)).toMatchObject([{ state: "unknown" }]);
});

test("network-error: Status unknown with Check status", async () => {
  const { setScenario } = renderApp({ path: "/send" });
  const dialog = await fillAndReview();
  setScenario("network-error");
  fireEvent.click(within(dialog).getByRole("button", { name: SEND }));
  expect(await screen.findByText("Status unknown")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Check status" })).toBeEnabled();
});

test("db-unavailable: Transfer failed, No money moved", async () => {
  renderApp({ path: "/send", scenario: "db-unavailable" });
  fireEvent.click(within(await fillAndReview()).getByRole("button", { name: SEND }));
  expect(await screen.findByText("Transfer failed")).toBeInTheDocument();
  expect(screen.getByText("No money moved.")).toBeInTheDocument();
});

test("upstream-unavailable: Transfer failed with the account check message", async () => {
  renderApp({ path: "/send", scenario: "upstream-unavailable" });
  fireEvent.click(within(await fillAndReview()).getByRole("button", { name: SEND }));
  expect(await screen.findByText("No money moved. The account check couldn't run.")).toBeInTheDocument();
});

test("replica-lag: the balance keeps the value from the transfer response", async () => {
  renderApp({ path: "/send", scenario: "replica-lag" });
  fireEvent.click(within(await fillAndReview()).getByRole("button", { name: SEND }));
  expect(await screen.findByText("New balance RM 1,000.00")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Send another" }));
  // Q2 refetches after the write and answers 1250.00 with an older updated_at: ignored.
  await new Promise((resolve) => setTimeout(resolve, 150));
  expect(screen.getByText("Balance RM 1,000.00")).toBeInTheDocument();
});

test("run-active: Review is disabled with the reason and nothing but L1 is requested", async () => {
  const { requests } = renderApp({ path: "/send", scenario: "run-active" });
  expect(await screen.findByText(/An experiment run is in progress/)).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Review" })).toBeDisabled();
  expect(screen.getAllByText("Paused while an experiment run is in progress.").length).toBeGreaterThan(0);
  expect(requests.every((entry) => entry === L1)).toBe(true);
});

test("during a run the pasted-ID field is disabled, and a blur looks nothing up (CC-054)", async () => {
  const { requests, setScenario } = renderApp({ path: "/send", intervals: { runStatusMs: 50 } });
  await screen.findByText("Balance RM 1,250.00");
  const input = screen.getByLabelText("Account ID or name");
  fireEvent.change(input, { target: { value: FIXTURE_IDS.ravi } });
  setScenario("run-active");
  expect(await screen.findByText(/An experiment run is in progress/)).toBeInTheDocument();
  expect(screen.getByLabelText("Account ID or name")).toBeDisabled();
  const before = requests.length;
  fireEvent.blur(screen.getByLabelText("Account ID or name"));
  await new Promise((resolve) => setTimeout(resolve, 100));
  expect(requests.slice(before).filter((entry) => entry !== L1)).toEqual([]);
  expect(screen.queryByText(/Sending to/)).not.toBeInTheDocument();
});

test("a transfer in flight when a run starts still finishes and shows its outcome (SCREENS.md 1.6.4)", async () => {
  const { setScenario, requests } = renderApp({ path: "/send", scenario: "slow", slowMs: 400, timeoutMs: 2000, intervals: { runStatusMs: 50 } });
  fireEvent.click(within(await fillAndReview()).getByRole("button", { name: SEND }));
  await waitFor(() => expect(requests).toContain("POST /api/transfers"));
  setScenario("run-active");
  expect(await screen.findByText(/An experiment run is in progress/)).toBeInTheDocument();
  expect(await screen.findByText("Transfer sent", {}, { timeout: 3000 })).toBeInTheDocument();
  expect(requests.filter((entry) => entry === "POST /api/transfers")).toHaveLength(1);
});

test("a malformed balance hits the route error boundary (CC-040)", async () => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  const account = createMockDb().getAccount(FIXTURE_IDS.aisyah, "replica");
  renderApp({ path: "/send", overrides: [http.get("*/api/query/accounts/:id", () => HttpResponse.json({ ...account, balance: "12abc" }))] });
  expect(await screen.findByRole("heading", { name: "This page stopped working." })).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "Wallet" })).toBeInTheDocument();
});

test("a committed transfer with a malformed balance in the response still shows Transfer sent (review #1)", async () => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  const db = createMockDb();
  const malformedBalance = http.post("*/api/transfers", async ({ request }) => {
    const result = db.transfer(await request.json());
    if (!result.ok) return HttpResponse.json(errorBody(result.code, result.message), { status: result.status });
    return HttpResponse.json({ ...result.body, from_balance_after: "12abc" }, { status: result.status });
  });
  renderApp({ path: "/send", db, overrides: [malformedBalance] });
  fireEvent.click(within(await fillAndReview()).getByRole("button", { name: SEND }));
  expect(await screen.findByText("Transfer sent")).toBeInTheDocument();
  // The malformed value is never shown; the healthy Q2 refetch then supplies the real new balance.
  expect(await screen.findByText("New balance RM 1,000.00")).toBeInTheDocument();
  expect(db.getAccount(FIXTURE_IDS.aisyah, "primary")?.balance).toBe("1000.0000");
});

test("after Check status finds the transfer, a pre-write balance is never shown as the new balance (review #3)", async () => {
  const db = createMockDb();
  // The server commits, then the connection drops before the response arrives.
  const commitThenDrop = http.post("*/api/transfers", async ({ request }) => {
    db.transfer(await request.json());
    return HttpResponse.error();
  });
  renderApp({ path: "/send", db, scenario: "replica-lag", overrides: [commitThenDrop] });
  fireEvent.click(within(await fillAndReview()).getByRole("button", { name: SEND }));
  expect(await screen.findByText("Status unknown")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Check status" }));
  expect(await screen.findByText("Transfer sent")).toBeInTheDocument();
  await new Promise((resolve) => setTimeout(resolve, 150));
  expect(screen.queryByText("New balance RM 1,250.00")).not.toBeInTheDocument();
  expect(screen.getByText("New balance unavailable.")).toBeInTheDocument();
});

test("when an outcome replaces the form, focus moves to the outcome heading (CC-067)", async () => {
  const { setScenario } = renderApp({ path: "/send" });
  const dialog = await fillAndReview();
  setScenario("timeout");
  fireEvent.click(within(dialog).getByRole("button", { name: SEND }));
  await screen.findByText("Status unknown");
  await waitFor(() => expect(document.activeElement).toHaveTextContent(/^Status unknown$/));
  setScenario("normal");
  fireEvent.click(screen.getByRole("button", { name: "Check status" }));
  await screen.findByText("Not sent");
  await waitFor(() => expect(document.activeElement).toHaveTextContent(/^Not sent$/));
  fireEvent.click(screen.getByRole("button", { name: "Send again" }));
  fireEvent.click(within(await screen.findByRole("dialog", { name: "Review transfer" })).getByRole("button", { name: SEND }));
  await screen.findByText("Transfer sent");
  await waitFor(() => expect(document.activeElement).toHaveTextContent(/^Transfer sent$/));
});
