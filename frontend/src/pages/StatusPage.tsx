import type { UseQueryResult } from "@tanstack/react-query";
import { CircleX } from "lucide-react";
import { useId, type ReactNode } from "react";
import type { components } from "../api/schema";
import { useApi } from "../app/ApiContext";
import { useIntervals } from "../app/AppConfig";
import { queryKeys, readServiceStatus, type ServiceName } from "../app/queries";
import { useRunStatus } from "../app/runStatus";
import { useWalletQuery } from "../app/useWalletQuery";
import { Card } from "../components/data/Card";
import { Timestamp } from "../components/data/Timestamp";
import { ServiceHealthPanel, type ServiceHealthRow } from "../components/feedback/ServiceHealthPanel";
import { PageHeader } from "../components/layout/PageHeader";

type ServiceStatus = components["schemas"]["ServiceStatus"];

const LABELS: Record<ServiceName, string> = { account: "Account", transaction: "Transaction", query: "Query", notification: "Notification" };

/** S1 every 5s while this route is open. useWalletQuery pauses it during a run; the interval stops when hidden or left (SCREENS.md 1.5). */
const useServiceStatus = (service: ServiceName) => {
  const api = useApi();
  const { statusMs } = useIntervals();
  return useWalletQuery({ queryKey: queryKeys.serviceStatus(service), queryFn: () => readServiceStatus(api, service), refetchInterval: statusMs });
};

/** A service that did not answer is unreachable, and its role cannot be known. */
const toRow = (service: ServiceName, query: UseQueryResult<ServiceStatus, Error>): ServiceHealthRow => ({
  name: LABELS[service],
  reachable: query.isError ? false : query.data ? query.data.db_reachable : null,
  dbRole: query.isError ? "unknown" : (query.data?.db_role ?? "unknown"),
  latencyMs: query.isError ? null : (query.data?.latency_ms ?? null),
  checkedAt: query.data?.checked_at ?? null,
});

/** Idle, Running (with run ID and end time) or Unreachable (SCREENS.md 4.8). */
const LoadGeneratorCard = () => {
  const run = useRunStatus();
  const headingId = useId();
  let value: ReactNode;
  if (!run.known) value = <p className="text-body-md text-fg-muted">Checking</p>;
  else if (run.reachable === false)
    value = (
      <p className="inline-flex items-center gap-xs text-body-md text-danger-fg">
        <CircleX aria-hidden className="size-4" />
        Unreachable
      </p>
    );
  else if (run.running)
    value = (
      <div className="flex flex-col gap-xs text-body-md text-fg">
        <p className="text-label-lg">Running</p>
        <p className="flex flex-wrap items-center gap-xs">
          Run <span className="font-mono text-mono-sm">{run.runId ?? "unknown"}</span>
        </p>
        {run.endsAt ? (
          <p>
            Ends <Timestamp iso={run.endsAt} />
          </p>
        ) : null}
      </div>
    );
  else value = <p className="text-body-md text-fg">Idle</p>;
  return (
    <Card aria-labelledby={headingId} className="flex flex-col gap-sm">
      <h2 id={headingId} className="text-label-lg text-fg">
        Load Generator
      </h2>
      {value}
    </Card>
  );
};

/** SCREENS.md 4.8: service health and the database role each service sees. */
export const StatusPage = () => {
  const { running } = useRunStatus();
  const account = useServiceStatus("account");
  const transaction = useServiceStatus("transaction");
  const query = useServiceStatus("query");
  const notification = useServiceStatus("notification");
  const all = [account, transaction, query, notification];
  const rows = [toRow("account", account), toRow("transaction", transaction), toRow("query", query), toRow("notification", notification)];
  const nothingYet = all.every((item) => item.data === undefined && !item.isError);

  return (
    <div className="mx-auto flex max-w-table flex-col gap-lg">
      <PageHeader title="System status" description="Checks pause during evaluation runs and continue during demo runs. Use Grafana to watch a run." />
      {running ? <p className="text-body-sm text-fg-muted">Paused during experiment run</p> : null}
      <ServiceHealthPanel rows={rows} state={nothingYet ? "loading" : "ready"} />
      <LoadGeneratorCard />
    </div>
  );
};
