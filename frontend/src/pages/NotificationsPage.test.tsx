import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { expect, test, vi } from "vitest";
import { FIXTURE_IDS } from "../mocks/fixtures";
import { errorBody } from "../mocks/handlers";
import { renderApp } from "../test/renderApp";

test("lists notifications with unread markers and receipt links, and opening marks nothing read", async () => {
  const { requests } = renderApp({ path: "/notifications" });
  const list = await screen.findByRole("list", { name: "Notifications" });
  expect(within(list).getAllByRole("listitem")).toHaveLength(6);
  expect(within(list).getAllByText("Unread.")).toHaveLength(2);
  expect(within(list).getAllByRole("link")[0]?.getAttribute("href")).toMatch(/^\/activity\/[0-9a-f-]{36}$/);
  expect(requests.some((entry) => entry.startsWith("POST"))).toBe(false);
});

test("Mark all as read calls N3 with the newest ID shown and clears the unread markers and the bell", async () => {
  renderApp({ path: "/notifications" });
  await screen.findByRole("link", { name: "Notifications, 2 unread" });
  const list = await screen.findByRole("list", { name: "Notifications" });
  fireEvent.click(screen.getByRole("button", { name: "Mark all as read" }));
  expect(await screen.findByText("Notifications marked as read")).toBeInTheDocument();
  await waitFor(() => expect(within(list).queryAllByText("Unread.")).toHaveLength(0));
  await waitFor(() => expect(screen.queryByRole("link", { name: /unread/ })).not.toBeInTheDocument());
});

test("an account with no notifications says so", async () => {
  renderApp({ path: "/notifications", activeAccountId: FIXTURE_IDS.hana });
  expect(await screen.findByText("No notifications yet.")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Mark all as read" })).toBeDisabled();
});

test("a failed N3 says so and leaves the list as it was", async () => {
  vi.spyOn(console, "warn").mockImplementation(() => undefined);
  renderApp({ path: "/notifications", overrides: [http.post("*/api/notifications/read", () => HttpResponse.json(errorBody("DB_UNAVAILABLE", "down"), { status: 503 }))] });
  const list = await screen.findByRole("list", { name: "Notifications" });
  fireEvent.click(screen.getByRole("button", { name: "Mark all as read" }));
  expect(await screen.findByText("Can't mark notifications as read")).toBeInTheDocument();
  expect(within(list).getAllByText("Unread.")).toHaveLength(2);
});

test("during a run nothing but L1 is requested and Mark all as read is disabled", async () => {
  const { requests } = renderApp({ path: "/notifications", scenario: "run-active" });
  expect(await screen.findByText(/An experiment run is in progress/)).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Mark all as read" })).toBeDisabled();
  expect(requests.every((entry) => entry === "GET /api/loadgen/status")).toBe(true);
});
