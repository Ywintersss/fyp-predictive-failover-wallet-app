import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { expect, test, vi } from "vitest";
import { ACTIVE_ACCOUNT_KEY } from "../app/activeAccount";
import { createMockDb } from "../mocks/db";
import { errorBody } from "../mocks/handlers";
import { renderApp } from "../test/renderApp";

const recordAccountIds = (ids: string[]) =>
  http.post("*/api/accounts", async ({ request }) => {
    const body: unknown = await request.clone().json();
    if (typeof body === "object" && body !== null && "id" in body) ids.push(String(body.id));
    return undefined;
  });

const open = async (name: string) => {
  fireEvent.change(await screen.findByLabelText("Owner name"), { target: { value: name } });
  fireEvent.click(screen.getByRole("button", { name: "Open account" }));
};

test("the form has the owner name and a disabled MYR currency select", async () => {
  renderApp({ path: "/accounts/new" });
  expect(await screen.findByLabelText("Owner name")).toHaveAttribute("maxLength", "80");
  const currency = screen.getByLabelText("Currency");
  expect(currency).toBeDisabled();
  expect(currency).toHaveValue("MYR");
  expect(screen.getByText("Other currencies aren't available yet.")).toBeInTheDocument();
});

test("an empty name is caught before any request", async () => {
  const { requests } = renderApp({ path: "/accounts/new" });
  await screen.findByRole("button", { name: "Open account" });
  await waitFor(() => expect(screen.getByRole("button", { name: "Open account" })).toBeEnabled());
  await open("   ");
  expect(await screen.findByText("Enter the owner's name.")).toBeInTheDocument();
  expect(requests.some((entry) => entry.startsWith("POST"))).toBe(false);
});

test("success shows the new ID; Use this account makes it active and goes home", async () => {
  const db = createMockDb();
  const { router } = renderApp({ path: "/accounts/new", db, activeAccountId: null });
  await waitFor(() => expect(screen.getByRole("button", { name: "Open account" })).toBeEnabled());
  await open("Farah Aziz");
  expect(await screen.findByText("Account opened")).toBeInTheDocument();
  // The shell's Find by ID popover has a "Use this account" button too: use the one in the alert.
  fireEvent.click(within(screen.getByRole("alert")).getByRole("button", { name: "Use this account" }));
  await waitFor(() => expect(router.state.location.pathname).toBe("/"));
  const id = window.localStorage.getItem(ACTIVE_ACCOUNT_KEY) ?? "";
  expect(db.getAccount(id, "primary")?.owner_name).toBe("Farah Aziz");
});

test("Top up makes the new account active and goes to /topup", async () => {
  const { router } = renderApp({ path: "/accounts/new" });
  await waitFor(() => expect(screen.getByRole("button", { name: "Open account" })).toBeEnabled());
  await open("Farah Aziz");
  fireEvent.click(await screen.findByRole("button", { name: "Top up" }));
  await waitFor(() => expect(router.state.location.pathname).toBe("/topup"));
});

test("a timeout shows Status unknown, and pressing again reuses the same ID so only one account opens", async () => {
  const ids: string[] = [];
  const db = createMockDb();
  const { setScenario } = renderApp({ path: "/accounts/new", db, overrides: [recordAccountIds(ids)] });
  await waitFor(() => expect(screen.getByRole("button", { name: "Open account" })).toBeEnabled());
  setScenario("timeout");
  await open("Farah Aziz");
  expect(await screen.findByText("Status unknown")).toBeInTheDocument();
  expect(screen.getByText("Check status before opening another account.")).toBeInTheDocument();
  setScenario("normal");
  fireEvent.click(screen.getByRole("button", { name: "Open account" }));
  expect(await screen.findByText("Account opened")).toBeInTheDocument();
  expect(ids).toHaveLength(2);
  expect(ids[1]).toBe(ids[0]);
});

test("after Status unknown the ID is kept through a name edit (CC-053)", async () => {
  const ids: string[] = [];
  const db = createMockDb();
  const { setScenario } = renderApp({ path: "/accounts/new", db, overrides: [recordAccountIds(ids)] });
  await waitFor(() => expect(screen.getByRole("button", { name: "Open account" })).toBeEnabled());
  setScenario("timeout");
  await open("Farah Aziz");
  expect(await screen.findByText("Status unknown")).toBeInTheDocument();
  setScenario("normal");
  await open("Farah binti Aziz");
  expect(await screen.findByText("Account opened")).toBeInTheDocument();
  expect(ids).toHaveLength(2);
  expect(ids[1]).toBe(ids[0]);
  expect(db.getAccount(ids[0] ?? "", "primary")?.owner_name).toBe("Farah binti Aziz");
});

test("a 409 on the carried ID says the earlier attempt opened the account; Check status shows it (CC-062)", async () => {
  const ids: string[] = [];
  const db = createMockDb();
  const { setScenario } = renderApp({ path: "/accounts/new", db, overrides: [recordAccountIds(ids)] });
  await waitFor(() => expect(screen.getByRole("button", { name: "Open account" })).toBeEnabled());
  setScenario("timeout");
  await open("Farah Aziz");
  expect(await screen.findByText("Status unknown")).toBeInTheDocument();
  setScenario("normal");
  // The first attempt commits late with the original name, so the renamed resend is a 409.
  expect(db.createAccount({ id: ids[0], owner_name: "Farah Aziz", currency: "MYR" })).toMatchObject({ ok: true });
  await open("Farah binti Aziz");
  expect(
    await screen.findByText("An earlier attempt with this ID opened the account after all, so this one was not opened. Check status to see the account."),
  ).toBeInTheDocument();
  expect(screen.getByText("Not opened")).toBeInTheDocument();
  expect(screen.queryByText("Account not opened")).not.toBeInTheDocument();
  expect(ids[1]).toBe(ids[0]);
  fireEvent.click(screen.getByRole("button", { name: "Check status" }));
  expect(await screen.findByText("Account opened")).toBeInTheDocument();
  expect(within(screen.getByRole("alert")).getByText(/Farah Aziz/)).toBeInTheDocument();
});

test("a 409 on an ID that was never carried keeps Account not opened, and the next attempt gets a fresh ID", async () => {
  const ids: string[] = [];
  let conflicts = 1;
  const conflictOnce = http.post("*/api/accounts", () => {
    if (conflicts === 0) return undefined;
    conflicts -= 1;
    return HttpResponse.json(errorBody("IDEMPOTENCY_CONFLICT", "x"), { status: 409 });
  });
  renderApp({ path: "/accounts/new", overrides: [recordAccountIds(ids), conflictOnce] });
  await waitFor(() => expect(screen.getByRole("button", { name: "Open account" })).toBeEnabled());
  await open("Farah Aziz");
  expect(await screen.findByText("Account not opened")).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Check status" })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Open account" }));
  expect(await screen.findByText("Account opened")).toBeInTheDocument();
  expect(ids).toHaveLength(2);
  expect(ids[1]).not.toBe(ids[0]);
});

test("Status unknown offers Check status: a committed account shows Account opened (CC-062)", async () => {
  const db = createMockDb();
  const ids: string[] = [];
  // The server commits, then the connection drops before the response arrives.
  const commitThenDrop = http.post("*/api/accounts", async ({ request }) => {
    const body: unknown = await request.json();
    if (typeof body === "object" && body !== null && "id" in body) ids.push(String(body.id));
    db.createAccount(body);
    return HttpResponse.error();
  });
  renderApp({ path: "/accounts/new", db, overrides: [commitThenDrop] });
  await waitFor(() => expect(screen.getByRole("button", { name: "Open account" })).toBeEnabled());
  await open("Farah Aziz");
  expect(await screen.findByText("Status unknown")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Check status" }));
  expect(await screen.findByText("Account opened")).toBeInTheDocument();
  expect(within(screen.getByRole("alert")).getByText(/Farah Aziz/)).toBeInTheDocument();
  expect(db.getAccount(ids[0] ?? "", "primary")?.owner_name).toBe("Farah Aziz");
});

test("Check status that finds nothing shows Not opened and keeps the ID carried (CC-062)", async () => {
  const ids: string[] = [];
  const { setScenario } = renderApp({ path: "/accounts/new", overrides: [recordAccountIds(ids)] });
  await waitFor(() => expect(screen.getByRole("button", { name: "Open account" })).toBeEnabled());
  setScenario("timeout");
  await open("Farah Aziz");
  expect(await screen.findByText("Status unknown")).toBeInTheDocument();
  setScenario("normal");
  fireEvent.click(screen.getByRole("button", { name: "Check status" }));
  expect(await screen.findByText("Not opened")).toBeInTheDocument();
  expect(screen.queryByText("Status unknown")).not.toBeInTheDocument();
  await open("Farah binti Aziz");
  expect(await screen.findByText("Account opened")).toBeInTheDocument();
  expect(ids).toHaveLength(2);
  expect(ids[1]).toBe(ids[0]);
});

test("Check status that cannot reach the primary stays unknown (CC-062)", async () => {
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
  const { setScenario } = renderApp({ path: "/accounts/new" });
  await waitFor(() => expect(screen.getByRole("button", { name: "Open account" })).toBeEnabled());
  setScenario("timeout");
  await open("Farah Aziz");
  expect(await screen.findByText("Status unknown")).toBeInTheDocument();
  setScenario("db-unavailable");
  fireEvent.click(screen.getByRole("button", { name: "Check status" }));
  expect(await screen.findByText("Still can't reach the service. Check again in a moment.")).toBeInTheDocument();
  expect(screen.getByText("Status unknown")).toBeInTheDocument();
});

test("Check status on Open account follows the read freeze (CC-062)", async () => {
  const { setScenario, requests } = renderApp({ path: "/accounts/new", intervals: { runStatusMs: 50 } });
  await waitFor(() => expect(screen.getByRole("button", { name: "Open account" })).toBeEnabled());
  setScenario("timeout");
  await open("Farah Aziz");
  expect(await screen.findByText("Status unknown")).toBeInTheDocument();
  setScenario("run-active");
  expect(await screen.findByText(/An experiment run is in progress/)).toBeInTheDocument();
  const check = screen.getByRole("button", { name: "Check status" });
  expect(check).toBeDisabled();
  const before = requests.length;
  fireEvent.click(check);
  await new Promise((resolve) => setTimeout(resolve, 100));
  expect(requests.slice(before).filter((entry) => entry !== "GET /api/loadgen/status")).toEqual([]);
});

test("without an unknown attempt, each press gets a fresh ID, even for the same name (CC-053)", async () => {
  const ids: string[] = [];
  renderApp({ path: "/accounts/new", scenario: "db-unavailable", overrides: [recordAccountIds(ids)] });
  await waitFor(() => expect(screen.getByRole("button", { name: "Open account" })).toBeEnabled());
  await open("Farah Aziz");
  expect(await screen.findByText("Account not opened")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Open account" }));
  await waitFor(() => expect(ids).toHaveLength(2));
  expect(ids[1]).not.toBe(ids[0]);
});

test("after an account is opened, the next form starts with a fresh ID (CC-053)", async () => {
  const ids: string[] = [];
  const { router, setScenario } = renderApp({ path: "/accounts/new", overrides: [recordAccountIds(ids)] });
  await waitFor(() => expect(screen.getByRole("button", { name: "Open account" })).toBeEnabled());
  setScenario("timeout");
  await open("Farah Aziz");
  expect(await screen.findByText("Status unknown")).toBeInTheDocument();
  setScenario("normal");
  fireEvent.click(screen.getByRole("button", { name: "Open account" }));
  expect(await screen.findByText("Account opened")).toBeInTheDocument();
  await router.navigate("/");
  await waitFor(() => expect(screen.queryByText("Account opened")).not.toBeInTheDocument());
  await router.navigate("/accounts/new");
  await waitFor(() => expect(screen.getByRole("button", { name: "Open account" })).toBeEnabled());
  await open("Farah Aziz");
  expect(await screen.findByText("Account opened")).toBeInTheDocument();
  expect(ids).toHaveLength(3);
  expect(ids[2]).not.toBe(ids[0]);
});

test("db-unavailable: Account not opened", async () => {
  renderApp({ path: "/accounts/new", scenario: "db-unavailable" });
  await waitFor(() => expect(screen.getByRole("button", { name: "Open account" })).toBeEnabled());
  await open("Farah Aziz");
  expect(await screen.findByText("Account not opened")).toBeInTheDocument();
});

test("during a run Open account is disabled with the reason", async () => {
  renderApp({ path: "/accounts/new", scenario: "run-active" });
  expect(await screen.findByText(/An experiment run is in progress/)).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Open account" })).toBeDisabled();
});

test("when Account opened replaces the form, focus moves to its heading (CC-067)", async () => {
  renderApp({ path: "/accounts/new" });
  await waitFor(() => expect(screen.getByRole("button", { name: "Open account" })).toBeEnabled());
  await open("Farah Aziz");
  await screen.findByText("Account opened");
  await waitFor(() => expect(document.activeElement).toHaveTextContent(/^Account opened$/));
});

test("Account opened after Check status shows the owner name from A2, never from the form (CC-070)", async () => {
  const ids: string[] = [];
  const db = createMockDb();
  const { setScenario } = renderApp({ path: "/accounts/new", db, overrides: [recordAccountIds(ids)] });
  await waitFor(() => expect(screen.getByRole("button", { name: "Open account" })).toBeEnabled());
  setScenario("timeout");
  await open("Farah Aziz");
  expect(await screen.findByText("Status unknown")).toBeInTheDocument();
  setScenario("normal");
  // The first attempt commits late under the original name; the form now holds an edited one.
  expect(db.createAccount({ id: ids[0], owner_name: "Farah Aziz", currency: "MYR" })).toMatchObject({ ok: true });
  fireEvent.change(screen.getByLabelText("Owner name"), { target: { value: "Farah binti Aziz" } });
  fireEvent.click(screen.getByRole("button", { name: "Check status" }));
  expect(await screen.findByText("Account opened")).toBeInTheDocument();
  const alert = screen.getByRole("alert");
  expect(within(alert).getByText(/Farah Aziz/)).toBeInTheDocument();
  expect(within(alert).queryByText(/binti/)).not.toBeInTheDocument();
});
