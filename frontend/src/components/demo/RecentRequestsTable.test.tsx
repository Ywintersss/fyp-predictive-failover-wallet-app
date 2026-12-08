import { render, screen, within } from "@testing-library/react";
import { expect, test } from "vitest";
import { RecentRequestsTable } from "./RecentRequestsTable";
import type { LiveSample, Milestone } from "./types";

const LOAD = "2026-12-08T10:00:00.000Z";
const INJ = "2026-12-08T10:01:10.000Z"; // offset -70 s
const samples: LiveSample[] = [
  { t_s: 82.46, op: "transfer", outcome: "ack", latency_ms: 41.7 },
  { t_s: 82.4, op: "balance_read", outcome: "rejected", latency_ms: 3.2 },
  { t_s: 82.1, op: "transfer", outcome: "timeout", latency_ms: null },
  { t_s: 81.9, op: "transfer", outcome: "conn_error", latency_ms: null },
  { t_s: 65.04, op: "transfer", outcome: "server_error", latency_ms: 12 },
];
const ms = (kind: Milestone["kind"], at: string): Milestone => ({ kind, at, t_inj_s: null });

const bodyRows = () => screen.getAllByRole("row").slice(1);

test("caption, columns and every outcome and operation, newest first, after the injection", () => {
  render(<RecentRequestsTable samples={samples} milestones={[ms("load_started", LOAD), ms("fault_injected", INJ)]} />);
  const table = screen.getByRole("table", { name: "Latest 20 requests from the Load Generator" });
  expect(within(table).getByRole("columnheader", { name: "Seconds from fault" })).toBeInTheDocument();
  const rows = bodyRows().map((row) => within(row).getAllByRole("cell").map((cell) => cell.textContent));
  expect(rows).toEqual([
    ["+12.5", "Transfer", "Acknowledged", "42"],
    ["+12.4", "Balance read", "Rejected", "3"],
    ["+12.1", "Transfer", "Timed out", "n/a"],
    ["+11.9", "Transfer", "No connection", "n/a"],
    ["-5.0", "Transfer", "Server error", "12"],
  ]);
});

test("before the injection, times are seconds since load start", () => {
  render(<RecentRequestsTable samples={samples.slice(0, 1)} milestones={[ms("load_started", LOAD)]} />);
  expect(screen.getByRole("columnheader", { name: "Seconds since load start" })).toBeInTheDocument();
  expect(within(bodyRows()[0] as HTMLElement).getAllByRole("cell")[0]).toHaveTextContent("82.5");
});

test("samples with the same t_s each get a row", () => {
  const twin: LiveSample = { t_s: 5, op: "transfer", outcome: "ack", latency_ms: 10 };
  render(<RecentRequestsTable samples={[twin, twin]} milestones={[]} />);
  expect(bodyRows()).toHaveLength(2);
});

test("no samples shows the empty message and is not a live region", () => {
  const { container } = render(<RecentRequestsTable samples={[]} milestones={[]} />);
  expect(screen.getByText("No requests yet.")).toBeInTheDocument();
  expect(container.querySelector("[aria-live]")).toBeNull();
});
