import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import type { RequestDebug } from "../../lib/api";
import { ToastProvider } from "../feedback/Toast";
import { DebugDetails } from "./DebugDetails";

const debug: RequestDebug = {
  method: "POST",
  path: "/api/transfers",
  status: 503,
  kind: "envelope",
  code: "DB_UNAVAILABLE",
  requestId: "req-42",
  transactionId: "7f1c2b3a-4d5e-4f60-8a71-b2c3d4e5f607",
  elapsedMs: 118,
  startedAtUtc: "2026-09-26T10:00:00.000Z",
};

const renderDetails = (props: { debug: RequestDebug; enabled?: boolean }) =>
  render(
    <ToastProvider>
      <DebugDetails {...props} />
    </ToastProvider>,
  );

test("shows the seven debug fields of SCREENS.md 2.3 in a details element", () => {
  renderDetails({ debug, enabled: true });
  const block = screen.getByText("Debug detail").closest("details");
  expect(block).not.toBeNull();
  const scope = within(block as HTMLElement);
  expect(scope.getByText("POST /api/transfers")).toBeInTheDocument();
  expect(scope.getByText("503")).toBeInTheDocument();
  expect(scope.getByText("envelope code DB_UNAVAILABLE")).toBeInTheDocument();
  expect(scope.getByText("req-42")).toBeInTheDocument();
  expect(scope.getByText(debug.transactionId ?? "")).toBeInTheDocument();
  expect(scope.getByText("118 ms")).toBeInTheDocument();
  expect(scope.getByText("2026-09-26T10:00:00.000Z")).toBeInTheDocument();
});

test("an id_mismatch shows the sent ID and the returned ID (CC-050)", () => {
  const returned = "11111111-1111-4111-8111-111111111111";
  renderDetails({ debug: { ...debug, status: 201, kind: "id_mismatch", code: null, returnedId: returned }, enabled: true });
  const block = within(screen.getByText("Debug detail").closest("details") as HTMLElement);
  expect(block.getByText("Sent ID").nextElementSibling).toHaveTextContent(debug.transactionId ?? "");
  expect(block.getByText("Returned ID").nextElementSibling).toHaveTextContent(returned);
});

test("an id_mismatch with no id in the body reads the returned ID as None", () => {
  renderDetails({ debug: { ...debug, status: 201, kind: "id_mismatch", code: null, returnedId: null }, enabled: true });
  const block = within(screen.getByText("Debug detail").closest("details") as HTMLElement);
  expect(block.getByText("Returned ID").nextElementSibling).toHaveTextContent("None");
});

test("other kinds do not show the ID comparison rows", () => {
  renderDetails({ debug, enabled: true });
  expect(screen.queryByText("Returned ID")).not.toBeInTheDocument();
  expect(screen.queryByText("Sent ID")).not.toBeInTheDocument();
});

test("no response and missing fields read as words, not blanks", () => {
  renderDetails({ debug: { ...debug, status: null, kind: "timeout", code: null, requestId: null }, enabled: true });
  expect(screen.getByText("No response")).toBeInTheDocument();
  expect(screen.getByText("timeout")).toBeInTheDocument();
  expect(screen.getByText("None")).toBeInTheDocument();
});

test("renders nothing when debug detail is off (prod builds)", () => {
  renderDetails({ debug, enabled: false });
  expect(screen.queryByText("Debug detail")).not.toBeInTheDocument();
});

test("Copy as JSON copies every field", async () => {
  const writeText = vi.fn().mockResolvedValue(undefined);
  Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
  renderDetails({ debug, enabled: true });
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Copy as JSON" }));
  });
  expect(JSON.parse(writeText.mock.calls[0]?.[0] as string)).toEqual(debug);
});

test("a failed copy says so instead of failing silently", async () => {
  Object.defineProperty(navigator, "clipboard", { value: { writeText: vi.fn().mockRejectedValue(new Error("denied")) }, configurable: true });
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  renderDetails({ debug, enabled: true });
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Copy as JSON" }));
  });
  expect(screen.getByRole("alert")).toHaveTextContent("Copy failed. Select the text and copy it.");
});
