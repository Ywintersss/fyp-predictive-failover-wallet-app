import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { ToastProvider } from "../feedback/Toast";
import { AmountText } from "./AmountText";
import { initials } from "./Avatar";
import { BalanceCard } from "./BalanceCard";
import { DataTable, type Column } from "./DataTable";
import { IdText } from "./IdText";
import { StatusBadge } from "./StatusBadge";
import { Timestamp } from "./Timestamp";

const ID = "3f2a9c1e-0b6f-4a5b-9d51-3a2d7f6e81be";

test.each([
  ["sent", "Sent"],
  ["received", "Received"],
  ["topup", "Top-up"],
  ["failed", "Failed"],
  ["unknown", "Unknown"],
  ["not_sent", "Not sent"],
  ["completed", "Completed"],
] as const)("StatusBadge %s shows an icon and the word %s", (kind, word) => {
  const { container } = render(<StatusBadge kind={kind} />);
  expect(screen.getByText(word)).toBeInTheDocument();
  expect(container.querySelector("svg")).not.toBeNull();
});

test("IdText truncates visually but keeps the full ID for everyone else", () => {
  render(
    <ToastProvider>
      <IdText id={ID} name="Account ID" />
    </ToastProvider>,
  );
  expect(screen.getByText("3f2a9c…81be")).toHaveAttribute("title", ID);
  expect(screen.getByText(ID)).toHaveClass("sr-only");
});

test("IdText copies, then confirms with a polite toast", async () => {
  const writeText = vi.fn().mockResolvedValue(undefined);
  Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
  render(
    <ToastProvider>
      <IdText id={ID} name="Account ID" />
    </ToastProvider>,
  );
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Copy Account ID" }));
  });
  expect(writeText).toHaveBeenCalledWith(ID);
  expect(within(screen.getByRole("status")).getByText("Account ID copied")).toBeInTheDocument();
});

test("IdText says so when copying fails, instead of failing silently", async () => {
  const writeText = vi.fn().mockRejectedValue(new Error("denied"));
  Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  render(
    <ToastProvider>
      <IdText id={ID} name="Account ID" />
    </ToastProvider>,
  );
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Copy Account ID" }));
  });
  expect(screen.getByRole("alert")).toHaveTextContent("Copy failed. Select the ID and copy it.");
});

test("AmountText signs by direction, and colour only supports the sign", () => {
  render(
    <>
      <AmountText amount="250.0000" direction="in" />
      <AmountText amount="250.0000" direction="out" />
    </>,
  );
  // Testing Library normalises the element text (NBSP becomes a space) but not the query, so query with a space.
  expect(screen.getByText("+RM 250.00")).toHaveClass("tabular-nums");
  expect(screen.getByText("-RM 250.00")).toBeInTheDocument();
});

test("BalanceCard states", () => {
  const { rerender } = render(<BalanceCard balance="1250.0000" asOf="2026-09-26T07:00:00Z" />);
  expect(screen.getByText("RM 1,250.00")).toBeInTheDocument();
  rerender(<BalanceCard balance="1250.0000" asOf="2026-09-26T07:00:00Z" status="last-known" />);
  expect(screen.getByText("Last known")).toBeInTheDocument();
  rerender(<BalanceCard balance="1250.0000" asOf="2026-09-26T07:00:00Z" status="paused" />);
  expect(screen.getByText("Paused during experiment run")).toBeInTheDocument();
  rerender(<BalanceCard balance={null} asOf={null} />);
  expect(screen.getByText("Balance unavailable")).toBeInTheDocument();
});

type Row = { id: string; reference: string };
const columns: Column<Row>[] = [{ key: "reference", header: "Reference", cell: (row) => row.reference }];

test("DataTable has loading, empty, error and ready states", () => {
  const props = { caption: "Recent activity", columns, rowKey: (row: Row) => row.id, emptyMessage: "No transactions yet" };
  const { rerender } = render(<DataTable {...props} rows={[]} state="loading" />);
  expect(screen.getByRole("table")).toHaveAttribute("aria-busy", "true");
  rerender(<DataTable {...props} rows={[]} state="ready" />);
  expect(screen.getByText("No transactions yet")).toBeInTheDocument();
  rerender(<DataTable {...props} rows={[]} state="error" errorMessage="Can't load activity. Try again in a moment." />);
  expect(screen.getByText("Can't load activity. Try again in a moment.")).toBeInTheDocument();
  rerender(<DataTable {...props} rows={[{ id: "1", reference: "Lunch" }]} state="ready" />);
  expect(screen.getByRole("cell", { name: "Lunch" })).toBeInTheDocument();
});

test("Timestamp shows local time with the UTC value in the tooltip", () => {
  render(<Timestamp iso="2026-09-26T07:00:00Z" />);
  const time = screen.getByText((_, element) => element?.tagName === "TIME");
  expect(time).toHaveAttribute("dateTime", "2026-09-26T07:00:00Z");
  expect(time.getAttribute("title")).toMatch(/UTC$/);
});

test("Timestamp reports an invalid value instead of printing Invalid Date", () => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  render(<Timestamp iso="not a date" />);
  expect(screen.getByText("Unknown time")).toBeInTheDocument();
});

test("initials take the first letters of the first two words", () => {
  expect(initials("aina binti rahman")).toBe("AB");
  expect(initials("Ben")).toBe("B");
  expect(initials("  ")).toBe("?");
});
