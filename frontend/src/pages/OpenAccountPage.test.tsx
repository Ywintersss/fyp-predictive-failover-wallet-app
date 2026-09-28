import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { http } from "msw";
import { expect, test } from "vitest";
import { ACTIVE_ACCOUNT_KEY } from "../app/activeAccount";
import { createMockDb } from "../mocks/db";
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
  expect(screen.getByText("Check the account list before opening another.")).toBeInTheDocument();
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

test("a 409 on the carried ID ends the carry: the next attempt gets a fresh ID (CC-053)", async () => {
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
  expect(await screen.findByText("Account not opened")).toBeInTheDocument();
  expect(ids[1]).toBe(ids[0]);
  fireEvent.click(screen.getByRole("button", { name: "Open account" }));
  expect(await screen.findByText("Account opened")).toBeInTheDocument();
  expect(ids).toHaveLength(3);
  expect(ids[2]).not.toBe(ids[0]);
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
