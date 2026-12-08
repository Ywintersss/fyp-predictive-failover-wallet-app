import { DataTable, type Column } from "../data/DataTable";
import { RequestOutcomeChip } from "./chips";
import { tInjOffsetS } from "./placement";
import type { LiveSample, Milestone } from "./types";

export interface RecentRequestsTableProps {
  samples: LiveSample[]; // X2's samples as received, newest first
  milestones: Milestone[];
}

type Row = { index: number; sample: LiveSample };

const OPERATION: Record<LiveSample["op"], string> = { transfer: "Transfer", balance_read: "Balance read" };

/** One decimal, with a sign once times are from the fault ("+12.4", "-3.0"). */
const formatTime = (t: number, signed: boolean): string => {
  const text = (Math.round(t * 10) / 10 + 0).toFixed(1);
  return signed && t >= 0 ? `+${text}` : text;
};

/**
 * The Load Generator's latest requests (SCREENS 4.10 item 7) on the Data table component.
 * Not a live region: it changes every second.
 */
export const RecentRequestsTable = ({ samples, milestones }: RecentRequestsTableProps) => {
  const offset = tInjOffsetS(milestones);
  const columns: Column<Row>[] = [
    {
      key: "t",
      header: offset === null ? "Seconds since load start" : "Seconds from fault",
      cell: ({ sample }) => <span className="tabular-nums">{formatTime(offset === null ? sample.t_s : sample.t_s + offset, offset !== null)}</span>,
      align: "right",
    },
    { key: "op", header: "Operation", cell: ({ sample }) => OPERATION[sample.op] },
    { key: "outcome", header: "Outcome", cell: ({ sample }) => <RequestOutcomeChip outcome={sample.outcome} /> },
    {
      key: "latency",
      header: "Latency (ms)",
      cell: ({ sample }) => <span className="tabular-nums">{sample.latency_ms === null ? "n/a" : `${Math.round(sample.latency_ms)}`}</span>,
      align: "right",
    },
  ];
  return (
    <DataTable
      caption="Latest 20 requests from the Load Generator"
      columns={columns}
      // Samples can share a t_s, so rows are keyed by position.
      rows={samples.map((sample, index) => ({ index, sample }))}
      rowKey={(row) => `${row.index}`}
      state="ready"
      emptyMessage="No requests yet."
    />
  );
};
