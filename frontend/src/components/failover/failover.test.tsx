import { fireEvent, render, screen } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { ToastProvider } from "../feedback/Toast";
import { ConnectionLostBanner } from "./ConnectionLostBanner";
import { ErrorBoundaryPage } from "./ErrorBoundaryPage";
import { RunLockBanner } from "./RunLockBanner";
import { UnknownOutcome } from "./UnknownOutcome";

test("UnknownOutcome offers Check status and never Send again (DESIGN.md 10.7)", () => {
  const onCheckStatus = vi.fn();
  render(
    <ToastProvider>
      <UnknownOutcome transactionId="3f2a9c1e-0b6f-4a5b-9d51-3a2d7f6e81be" onCheckStatus={onCheckStatus} />
    </ToastProvider>,
  );
  expect(screen.getByText("Status unknown")).toBeInTheDocument();
  expect(screen.getByText(/money may or may not have moved/)).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Check status" }));
  expect(onCheckStatus).toHaveBeenCalled();
  expect(screen.queryByRole("button", { name: /send again/i })).toBeNull();
});

test("RunLockBanner states the end time when known", () => {
  const { rerender } = render(<RunLockBanner endsAt="2026-09-26T08:00:00Z" />);
  expect(screen.getByRole("status")).toHaveTextContent(/An experiment run is in progress\. Sending and live updates are paused until it ends at/);
  rerender(<RunLockBanner endsAt={null} />);
  expect(screen.getByRole("status")).toHaveTextContent("An experiment run is in progress. Sending and live updates are paused until it ends.");
});

test("ConnectionLostBanner uses the DESIGN.md copy", () => {
  render(<ConnectionLostBanner />);
  expect(screen.getByRole("status")).toHaveTextContent("Can't reach the wallet service. Showing the last data received.");
});

test("ErrorBoundaryPage shows detail only when asked", () => {
  const error = new Error("boom");
  const { rerender } = render(<ErrorBoundaryPage error={error} onReload={vi.fn()} />);
  expect(screen.getByRole("heading", { level: 1, name: "This page stopped working." })).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Reload" })).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "Go to home" })).toHaveAttribute("href", "/");
  expect(screen.queryByText("boom")).toBeNull();
  rerender(<ErrorBoundaryPage error={error} onReload={vi.fn()} showDetail />);
  expect(screen.getByText(/boom/)).toBeInTheDocument();
});

test("ErrorBoundaryPage accepts non-Error values", () => {
  render(<ErrorBoundaryPage error="plain string" showDetail />);
  expect(screen.getByText(/plain string/)).toBeInTheDocument();
});

test("UnknownOutcome's default message does not name a cause (CC-040)", () => {
  render(
    <ToastProvider>
      <UnknownOutcome transactionId="3f2a9c1e-0b6f-4a5b-9d51-3a2d7f6e81be" onCheckStatus={() => undefined} />
    </ToastProvider>,
  );
  expect(screen.getByText("The service didn't confirm this request, so money may or may not have moved. Check status before sending again.")).toBeInTheDocument();
});

test("UnknownOutcome disables Check status with a reason during a run", () => {
  render(
    <ToastProvider>
      <UnknownOutcome transactionId="3f2a9c1e-0b6f-4a5b-9d51-3a2d7f6e81be" onCheckStatus={() => undefined} disabledReason="Paused while an experiment run is in progress." />
    </ToastProvider>,
  );
  expect(screen.getByRole("button", { name: "Check status" })).toBeDisabled();
  expect(screen.getAllByText("Paused while an experiment run is in progress.").length).toBeGreaterThan(0);
});
