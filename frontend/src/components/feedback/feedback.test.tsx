import { act, fireEvent, render, screen } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { EmptyState } from "./EmptyState";
import { InlineAlert } from "./InlineAlert";
import { ServiceHealthPanel } from "./ServiceHealthPanel";
import { Skeleton } from "./Skeleton";
import { TOAST_DURATION_MS, ToastProvider, useToast } from "./Toast";

test.each(["info", "success", "warning", "danger"] as const)("InlineAlert %s has an icon and a heading", (variant) => {
  const { container } = render(<InlineAlert variant={variant} title="Transfer sent" />);
  expect(screen.getByText("Transfer sent")).toBeInTheDocument();
  expect(container.querySelector("svg")).not.toBeNull();
  expect(screen.queryByRole("alert")).toBeNull();
});

test("InlineAlert uses role=alert only when announcing an action's error", () => {
  render(<InlineAlert variant="danger" title="Transfer failed" announce>No money moved.</InlineAlert>);
  expect(screen.getByRole("alert")).toHaveTextContent("Transfer failed");
});

const ToastTrigger = () => {
  const toast = useToast();
  return (
    <button type="button" onClick={() => toast.show("Account ID copied")}>
      Copy
    </button>
  );
};

test("Toast announces politely and disappears", () => {
  vi.useFakeTimers();
  render(
    <ToastProvider>
      <ToastTrigger />
    </ToastProvider>,
  );
  fireEvent.click(screen.getByRole("button", { name: "Copy" }));
  const region = screen.getByRole("status");
  expect(region).toHaveAttribute("aria-live", "polite");
  expect(region).toHaveTextContent("Account ID copied");
  act(() => {
    vi.advanceTimersByTime(TOAST_DURATION_MS);
  });
  expect(region).not.toHaveTextContent("Account ID copied");
  vi.useRealTimers();
});

test("useToast outside the provider fails loudly", () => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  expect(() => render(<ToastTrigger />)).toThrow("useToast must be used inside ToastProvider");
});

test("Skeleton only pulses when motion is allowed", () => {
  const { container } = render(<Skeleton className="h-5 w-24" />);
  expect(container.firstElementChild?.className).toContain("motion-safe:animate-pulse");
});

test("EmptyState shows one line and an optional action", () => {
  render(<EmptyState message="No notifications yet." />);
  expect(screen.getByText("No notifications yet.")).toBeInTheDocument();
});

test("ServiceHealthPanel shows reachability as icon plus word", () => {
  render(
    <ServiceHealthPanel
      rows={[
        { name: "Transaction", reachable: true, dbRole: "primary", latencyMs: 4, checkedAt: "2026-09-26T07:00:00Z" },
        { name: "Query", reachable: false, dbRole: "unknown", latencyMs: null, checkedAt: null },
        { name: "Load Generator", reachable: null, dbRole: "unknown", latencyMs: null, checkedAt: null },
      ]}
    />,
  );
  // "Reachable" is also the column header, so look for the cell.
  expect(screen.getByRole("cell", { name: "Reachable" })).toBeInTheDocument();
  expect(screen.getByText("Unreachable")).toBeInTheDocument();
  expect(screen.getByText("Not checked")).toBeInTheDocument();
  expect(screen.getByText("Primary")).toBeInTheDocument();
  expect(screen.getByText("4 ms")).toBeInTheDocument();
  expect(screen.getAllByText("No answer")).toHaveLength(2);
});
