import { CircleCheck, CircleHelp, CircleX } from "lucide-react";
import { DataTable, type Column } from "../data/DataTable";
import { Timestamp } from "../data/Timestamp";

export type ServiceHealthRow = {
  name: string;
  /** null: no check has run yet. */
  reachable: boolean | null;
  dbRole: "primary" | "replica" | "unknown";
  latencyMs: number | null;
  checkedAt: string | null;
};

const ROLE_LABEL = { primary: "Primary", replica: "Replica", unknown: "Unknown" } as const;

const Reachability = ({ reachable }: { reachable: boolean | null }) => {
  if (reachable === null) {
    return (
      <span className="inline-flex items-center gap-xs text-warning-fg">
        <CircleHelp aria-hidden className="size-4" />
        Not checked
      </span>
    );
  }
  return reachable ? (
    <span className="inline-flex items-center gap-xs text-success-fg">
      <CircleCheck aria-hidden className="size-4" />
      Reachable
    </span>
  ) : (
    <span className="inline-flex items-center gap-xs text-danger-fg">
      <CircleX aria-hidden className="size-4" />
      Unreachable
    </span>
  );
};

const COLUMNS: Column<ServiceHealthRow>[] = [
  { key: "name", header: "Service", cell: (row) => row.name },
  { key: "reachable", header: "Reachable", cell: (row) => <Reachability reachable={row.reachable} /> },
  { key: "role", header: "Database role", cell: (row) => ROLE_LABEL[row.dbRole] },
  {
    key: "latency",
    header: "Response time",
    align: "right",
    cell: (row) => <span className="tabular-nums">{row.latencyMs === null ? "No answer" : `${row.latencyMs} ms`}</span>,
  },
  { key: "checked", header: "Last checked", cell: (row) => (row.checkedAt ? <Timestamp iso={row.checkedAt} /> : "Not checked yet") },
];

/** One row per service: name, reachability, database role, response time, last checked (DESIGN.md 10.5). */
export const ServiceHealthPanel = ({ rows, state = "ready" }: { rows: ServiceHealthRow[]; state?: "loading" | "error" | "ready" }) => (
  <DataTable
    caption="Service health"
    columns={COLUMNS}
    rows={rows}
    rowKey={(row) => row.name}
    state={state}
    emptyMessage="No services to show."
    errorMessage="Can't load service health. Try again in a moment."
  />
);
