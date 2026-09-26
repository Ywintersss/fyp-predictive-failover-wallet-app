import { useId } from "react";
import { formatMoney } from "../../lib/money";
import { Skeleton } from "../feedback/Skeleton";
import { Card } from "./Card";
import { Timestamp } from "./Timestamp";

export type BalanceCardProps = {
  balance: string | null;
  asOf: string | null;
  loading?: boolean;
  /** last-known: the latest read failed (SCREENS.md 4.1). paused: read freeze (SCREENS.md 1.6). */
  status?: "live" | "last-known" | "paused";
};

const STATUS_NOTE = { "last-known": "Last known", paused: "Paused during experiment run" } as const;

export const BalanceCard = ({ balance, asOf, loading = false, status = "live" }: BalanceCardProps) => {
  const labelId = useId();
  return (
  <Card aria-labelledby={labelId} className="flex flex-col gap-xs">
    <p id={labelId} className="text-label-md text-fg-muted">
      Balance
    </p>
    {loading ? (
      <Skeleton className="h-control-sm w-48" />
    ) : balance === null ? (
      <p className="text-headline-sm text-fg">Balance unavailable</p>
    ) : (
      <p className="text-metric-lg tabular-nums text-fg">{formatMoney(balance)}</p>
    )}
    <p className="flex flex-wrap gap-xs text-body-sm text-fg-muted">
      {asOf ? (
        <span>
          As of <Timestamp iso={asOf} />
        </span>
      ) : null}
      {status !== "live" ? <span>{STATUS_NOTE[status]}</span> : null}
    </p>
  </Card>
  );
};
