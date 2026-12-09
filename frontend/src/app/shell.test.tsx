import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { createMemoryRouter } from "react-router";
import { RouterProvider } from "react-router/dom";
import { expect, test, vi } from "vitest";
import { FIXTURE_IDS } from "../mocks/fixtures";
import { errorBody } from "../mocks/handlers";
import { renderApp } from "../test/renderApp";
import { ACTIVE_ACCOUNT_KEY } from "./activeAccount";
import { RouteError } from "./RouteError";

const LOST = "Can't reach the wallet service. Showing the last data received.";
const unavailable = () => HttpResponse.json(errorBody("DB_UNAVAILABLE", "down"), { status: 503 });

test("the header has the app name, the four links, the account picker, the bell and the theme toggle", async () => {
  renderApp();
  expect(screen.getByRole("link", { name: "Wallet" })).toHaveAttribute("href", "/");
  for (const name of ["Home", "Activity", "Notifications", "Status"]) {
    expect(screen.getAllByRole("link", { name })[0]).toBeInTheDocument();
  }
  expect(screen.getByRole("combobox", { name: "Active account" })).toBeInTheDocument();
  expect(screen.getByRole("group", { name: "Theme" })).toBeInTheDocument();
  expect(await screen.findByRole("link", { name: "Notifications, 2 unread" })).toHaveAttribute("href", "/notifications");
});

test("with no active account the app goes to /accounts/new with a note", async () => {
  const { router } = renderApp({ activeAccountId: null });
  expect(await screen.findByText("Pick an account or open a new one.")).toBeInTheDocument();
  expect(router.state.location.pathname).toBe("/accounts/new");
});

test("a saved account that no longer exists is cleared, with the same note", async () => {
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
  renderApp({ activeAccountId: "0f0e0d0c-0b0a-4908-8706-050403020100" });
  expect(await screen.findByText("Pick an account or open a new one.")).toBeInTheDocument();
  expect(window.localStorage.getItem(ACTIVE_ACCOUNT_KEY)).toBeNull();
});

test("db-unavailable: a 503 on the saved-account check keeps the account (CC-043 point 5, CC-055)", async () => {
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
  const { router, requests } = renderApp({ scenario: "db-unavailable" });
  await waitFor(() => expect(requests).toContain(`GET /api/accounts/${FIXTURE_IDS.aisyah}`));
  await new Promise((resolve) => setTimeout(resolve, 100));
  expect(router.state.location.pathname).toBe("/");
  expect(window.localStorage.getItem(ACTIVE_ACCOUNT_KEY)).toBe(FIXTURE_IDS.aisyah);
  expect(screen.queryByText("Pick an account or open a new one.")).not.toBeInTheDocument();
});

test("a saved value that is not an ID is ignored", async () => {
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
  window.localStorage.setItem(ACTIVE_ACCOUNT_KEY, "garbage");
  renderApp({ activeAccountId: null });
  expect(await screen.findByText("Pick an account or open a new one.")).toBeInTheDocument();
});

test("the picker lists Q1 accounts and switching saves the choice", async () => {
  renderApp();
  const picker = screen.getByRole("combobox", { name: "Active account" });
  await within(picker).findByRole("option", { name: /Daniel Tan/ });
  fireEvent.change(picker, { target: { value: FIXTURE_IDS.daniel } });
  expect(picker).toHaveValue(FIXTURE_IDS.daniel);
  expect(window.localStorage.getItem(ACTIVE_ACCOUNT_KEY)).toBe(FIXTURE_IDS.daniel);
});

test("Find account checks an ID with A2 before switching", async () => {
  renderApp();
  // Wait for the first reads: from Task 5 on, the button is disabled until L1 has answered.
  await within(screen.getByRole("combobox", { name: "Active account" })).findByRole("option", { name: /Daniel Tan/ });
  fireEvent.click(screen.getByRole("button", { name: "Find account" }));
  const input = screen.getByLabelText("Name or account ID");
  fireEvent.change(input, { target: { value: "nobody here" } });
  fireEvent.click(screen.getByRole("button", { name: "Use this account" }));
  expect(await screen.findByText("No account matches that name or ID.")).toBeInTheDocument();

  fireEvent.change(input, { target: { value: "0f0e0d0c-0b0a-4908-8706-050403020100" } });
  fireEvent.click(screen.getByRole("button", { name: "Use this account" }));
  expect(await screen.findByText("No account with that ID.")).toBeInTheDocument();

  fireEvent.change(input, { target: { value: FIXTURE_IDS.ravi } });
  fireEvent.click(screen.getByRole("button", { name: "Use this account" }));
  await waitFor(() => expect(window.localStorage.getItem(ACTIVE_ACCOUNT_KEY)).toBe(FIXTURE_IDS.ravi));
  // A found account closes the popover.
  expect(screen.queryByRole("button", { name: "Use this account" })).not.toBeInTheDocument();
});

test("Find account matches a name, ignoring case", async () => {
  renderApp();
  await within(screen.getByRole("combobox", { name: "Active account" })).findByRole("option", { name: /Daniel Tan/ });
  fireEvent.click(screen.getByRole("button", { name: "Find account" }));
  fireEvent.change(screen.getByLabelText("Name or account ID"), { target: { value: "  ravi " } });
  fireEvent.click(screen.getByRole("button", { name: "Use this account" }));
  await waitFor(() => expect(window.localStorage.getItem(ACTIVE_ACCOUNT_KEY)).toBe(FIXTURE_IDS.ravi));
});

test("Find account searches names on the server with Q1 q, not only the loaded accounts", async () => {
  // Only a request that carries q=zara can find this name: no loaded account has it.
  const search = http.get("*/api/query/accounts", ({ request }) =>
    new URL(request.url).searchParams.get("q") === "zara"
      ? HttpResponse.json({ items: [{ id: FIXTURE_IDS.hana, owner_name: "Zara Beyond Fifty", currency: "MYR" }], next_cursor: null })
      : undefined,
  );
  renderApp({ overrides: [search] });
  await within(screen.getByRole("combobox", { name: "Active account" })).findByRole("option", { name: /Daniel Tan/ });
  fireEvent.click(screen.getByRole("button", { name: "Find account" }));
  fireEvent.change(screen.getByLabelText("Name or account ID"), { target: { value: "zara" } });
  fireEvent.click(screen.getByRole("button", { name: "Use this account" }));
  await waitFor(() => expect(window.localStorage.getItem(ACTIVE_ACCOUNT_KEY)).toBe(FIXTURE_IDS.hana));
});

test("Find account says so when the name search fails", async () => {
  renderApp({ overrides: [http.get("*/api/query/accounts", ({ request }) => (new URL(request.url).searchParams.has("q") ? unavailable() : undefined))] });
  await within(screen.getByRole("combobox", { name: "Active account" })).findByRole("option", { name: /Daniel Tan/ });
  fireEvent.click(screen.getByRole("button", { name: "Find account" }));
  fireEvent.change(screen.getByLabelText("Name or account ID"), { target: { value: "ravi" } });
  fireEvent.click(screen.getByRole("button", { name: "Use this account" }));
  expect(await screen.findByText("Can't search right now. Try again in a moment.")).toBeInTheDocument();
});

test("the copy button beside the account picker copies the active account's ID", async () => {
  const writeText = vi.fn().mockResolvedValue(undefined);
  Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
  renderApp();
  await within(screen.getByRole("combobox", { name: "Active account" })).findByRole("option", { name: /Daniel Tan/ });
  fireEvent.click(screen.getByRole("button", { name: "Copy active account ID" }));
  await waitFor(() => expect(writeText).toHaveBeenCalledWith(window.localStorage.getItem(ACTIVE_ACCOUNT_KEY)));
  expect(await screen.findByText("Active account ID copied")).toBeInTheDocument();
});

test("Find account lists every name match to pick from when more than one matches", async () => {
  renderApp();
  await within(screen.getByRole("combobox", { name: "Active account" })).findByRole("option", { name: /Daniel Tan/ });
  fireEvent.click(screen.getByRole("button", { name: "Find account" }));
  fireEvent.change(screen.getByLabelText("Name or account ID"), { target: { value: "an" } });
  fireEvent.click(screen.getByRole("button", { name: "Use this account" }));
  expect(await screen.findByText("More than one account matches. Pick one below.")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: /Nur Hana/ }));
  await waitFor(() => expect(window.localStorage.getItem(ACTIVE_ACCOUNT_KEY)).toBe(FIXTURE_IDS.hana));
});

test("the connection-lost banner shows after a failed read and clears on the next successful one", async () => {
  // Every read but L1 fails until `down` flips, so no other read can clear the banner first.
  let down = true;
  const failReads = http.all("*/api/*", ({ request }) => (down && !request.url.includes("/loadgen/") ? unavailable() : undefined));
  renderApp({ intervals: { unreadMs: 150 }, overrides: [failReads] });
  expect(await screen.findByText(LOST)).toBeInTheDocument();
  down = false;
  await waitFor(() => expect(screen.queryByText(LOST)).not.toBeInTheDocument(), { timeout: 2000 });
});

test("a failing L1 never shows the connection-lost banner", async () => {
  renderApp({ overrides: [http.get("*/api/loadgen/status", unavailable)] });
  await within(screen.getByRole("combobox", { name: "Active account" })).findByRole("option", { name: /Daniel Tan/ });
  expect(screen.queryByText(LOST)).not.toBeInTheDocument();
});

test("an unknown path shows Page not found inside the shell", async () => {
  renderApp({ path: "/nowhere" });
  expect(screen.getByRole("heading", { level: 1, name: "Page not found." })).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "Go to home" })).toHaveAttribute("href", "/");
  expect(screen.getByRole("link", { name: "Wallet" })).toBeInTheDocument();
});

test("the route error boundary shows the SCREENS.md 4.9 page, with detail in debug mode, and logs the error", () => {
  const logged = vi.spyOn(console, "error").mockImplementation(() => undefined);
  const Boom = () => {
    throw new Error("kaboom");
  };
  const router = createMemoryRouter([{ path: "/", element: <Boom />, errorElement: <RouteError /> }]);
  render(<RouterProvider router={router} />);
  expect(screen.getByRole("heading", { name: "This page stopped working." })).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Reload" })).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "Go to home" })).toBeInTheDocument();
  expect(screen.getByText(/Error: kaboom/)).toBeInTheDocument();
  expect(logged).toHaveBeenCalledWith("A route stopped working", expect.any(Error));
});
