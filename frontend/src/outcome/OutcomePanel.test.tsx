import { fireEvent, render, screen, within } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { ToastProvider } from "../components/feedback/Toast";
import type { RequestDebug } from "../lib/api";
import type { OutcomeState } from "./machine";
import { failureFor, STILL_UNREACHABLE, UNKNOWN_MESSAGE } from "./messages";
import { OutcomePanel, RejectedNote } from "./OutcomePanel";

const ID = "7f1c2b3a-4d5e-4f60-8a71-b2c3d4e5f607";
const debug: RequestDebug = { method: "POST", path: "/api/transfers", status: 503, kind: "envelope", code: "DB_UNAVAILABLE", requestId: "r", transactionId: ID, elapsedMs: 9, startedAtUtc: "t" };
type State = OutcomeState<{ amount: string }, { balance: string }>;
const draft = { amount: "250.00" };

const renderPanel = (state: State, handlers: Partial<Record<"onCheck" | "onReset" | "onSendAgain", () => void>> = {}) =>
  render(
    <ToastProvider>
      <OutcomePanel
        kind="transfer"
        state={state}
        onCheck={handlers.onCheck ?? vi.fn()}
        onReset={handlers.onReset ?? vi.fn()}
        onSendAgain={handlers.onSendAgain ?? vi.fn()}
        renderSent={(sent) => <p>sent {sent.balance}</p>}
      />
    </ToastProvider>,
  );

test("failed: danger alert, No money moved, the transaction ID, debug detail and Start a new transfer", () => {
  const onReset = vi.fn();
  renderPanel({ status: "failed", draft, id: ID, failure: failureFor("transfer", "DB_UNAVAILABLE"), debug, carriedId: null }, { onReset });
  expect(screen.getByRole("alert")).toHaveTextContent("Transfer failed");
  expect(screen.getByText("No money moved.")).toBeInTheDocument();
  expect(within(screen.getByRole("alert")).getByText(ID)).toBeInTheDocument();
  expect(screen.getByText("Debug detail")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Start a new transfer" }));
  expect(onReset).toHaveBeenCalled();
});

test("unknown: the cause-neutral message and Check status, never Send again", () => {
  const onCheck = vi.fn();
  renderPanel({ status: "unknown", draft, id: ID, debug, title: null, message: null, carriedId: null }, { onCheck });
  expect(screen.getByText(UNKNOWN_MESSAGE)).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Send again" })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Check status" }));
  expect(onCheck).toHaveBeenCalled();
});

test("unknown after a failed check says so", () => {
  renderPanel({ status: "unknown", draft, id: ID, debug, title: null, message: STILL_UNREACHABLE, carriedId: null });
  expect(screen.getByText(STILL_UNREACHABLE)).toBeInTheDocument();
});

test("checking shows Check status as loading", () => {
  renderPanel({ status: "checking", draft, id: ID, debug, title: null, message: null, carriedId: null });
  expect(screen.getByRole("button", { name: "Check status" })).toHaveAttribute("aria-busy", "true");
});

test("not sent: offers Send again and Edit details", () => {
  const onSendAgain = vi.fn();
  renderPanel({ status: "not_sent", draft, id: ID, carriedId: ID }, { onSendAgain });
  expect(screen.getByText("The service has no record of this transfer, so no money moved. You can send it again.")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Send again" }));
  expect(onSendAgain).toHaveBeenCalled();
  expect(screen.getByRole("button", { name: "Edit details" })).toBeInTheDocument();
});

test("sent renders through renderSent", () => {
  renderPanel({ status: "sent", draft, id: ID, sent: { balance: "1000.0000" }, carriedId: null });
  expect(screen.getByText("sent 1000.0000")).toBeInTheDocument();
});

test("RejectedNote shows a form-level message and the debug block", () => {
  render(
    <ToastProvider>
      <RejectedNote rejection={{ field: null, message: "The service didn't accept these details. Check them and review again." }} debug={debug} />
    </ToastProvider>,
  );
  expect(screen.getByRole("alert")).toHaveTextContent("The service didn't accept these details.");
  expect(screen.getByText("Debug detail")).toBeInTheDocument();
});
