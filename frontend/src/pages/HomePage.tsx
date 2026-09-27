import { CircleAlert } from "lucide-react";
import { useId, useMemo, useState } from "react";
import { Link } from "react-router";
import { useRequiredAccount } from "../app/activeAccount";
import { useApi } from "../app/ApiContext";
import { useDisplayedBalance } from "../app/balances";
import { historyColumns } from "../app/history";
import { queryKeys, readHistory, readSummary } from "../app/queries";
import { useFreezeReason, useRunStatus } from "../app/runStatus";
import { useWalletQuery } from "../app/useWalletQuery";
import { Button, buttonClasses } from "../components/actions/Button";
import { AmountText } from "../components/data/AmountText";
import { BalanceCard } from "../components/data/BalanceCard";
import { Card } from "../components/data/Card";
import { DataTable } from "../components/data/DataTable";
import { IdText } from "../components/data/IdText";
import { EmptyState } from "../components/feedback/EmptyState";
import { Skeleton } from "../components/feedback/Skeleton";
import { Select } from "../components/forms/Select";
import { PageHeader } from "../components/layout/PageHeader";
import { monthLabel, recentMonths } from "../lib/months";

const PAUSED = "Paused during experiment run";

/** Send money and Top up. While frozen they are disabled buttons with one reason line (CC-047). */
const Actions = () => {
  const reason = useFreezeReason();
  if (reason !== null) {
    return (
      <div className="flex flex-col gap-xs">
        <div className="flex flex-wrap gap-sm">
          <Button disabled>Send money</Button>
          <Button variant="secondary" disabled>
            Top up
          </Button>
        </div>
        <p className="text-body-sm text-fg-muted">{reason}</p>
      </div>
    );
  }
  return (
    <div className="flex flex-wrap gap-sm">
      <Link to="/send" className={buttonClasses("primary")}>
        Send money
      </Link>
      <Link to="/topup" className={buttonClasses("secondary")}>
        Top up
      </Link>
    </div>
  );
};

/** Q5 with a month select: current month and the 5 before it (SCREENS.md 4.1.4). */
const MonthCard = ({ accountId }: { accountId: string }) => {
  const api = useApi();
  const { running } = useRunStatus();
  const months = useMemo(() => recentMonths(new Date(), 6), []);
  const [month, setMonth] = useState(months[0] ?? "");
  const headingId = useId();
  const selectId = useId();
  const summary = useWalletQuery({ queryKey: queryKeys.summary(accountId, month), queryFn: () => readSummary(api, accountId, month) });

  return (
    <Card aria-labelledby={headingId} className="flex flex-col gap-md">
      <div className="flex flex-wrap items-center justify-between gap-sm">
        <h2 id={headingId} className="text-label-lg text-fg">
          This month
        </h2>
        <div className="flex items-center gap-xs">
          <label htmlFor={selectId} className="text-label-md text-fg-muted">
            Month
          </label>
          <Select id={selectId} value={month} onChange={(event) => setMonth(event.target.value)}>
            {months.map((value) => (
              <option key={value} value={value}>
                {monthLabel(value)}
              </option>
            ))}
          </Select>
        </div>
      </div>
      {summary.data ? (
        <dl className="grid grid-cols-2 gap-md">
          <div className="flex flex-col gap-xs">
            <dt className="text-label-md text-fg-muted">Money in</dt>
            <dd className="text-metric-md">
              <AmountText amount={summary.data.money_in} direction="in" />
            </dd>
          </div>
          <div className="flex flex-col gap-xs">
            <dt className="text-label-md text-fg-muted">Money out</dt>
            <dd className="text-metric-md">
              <AmountText amount={summary.data.money_out} direction="out" />
            </dd>
          </div>
        </dl>
      ) : summary.isError ? (
        <p className="flex items-center gap-xs text-body-md text-danger-fg">
          <CircleAlert aria-hidden className="size-4 shrink-0" />
          Can't load this month's totals. Try again in a moment.
        </p>
      ) : (
        <div className="grid grid-cols-2 gap-md">
          <Skeleton className="h-control-sm" />
          <Skeleton className="h-control-sm" />
        </div>
      )}
      {running ? <p className="text-body-sm text-fg-muted">{PAUSED}</p> : null}
    </Card>
  );
};

/** Q3 with limit=5 and a link to /activity (SCREENS.md 4.1.5). */
const RecentActivity = ({ accountId }: { accountId: string }) => {
  const api = useApi();
  const { running } = useRunStatus();
  const headingId = useId();
  const recent = useWalletQuery({
    queryKey: queryKeys.history(accountId, "all", null, 5),
    queryFn: () => readHistory(api, accountId, { direction: null, cursor: null, limit: 5 }),
  });
  const rows = recent.data?.items ?? [];

  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-sm">
      <div className="flex flex-wrap items-center justify-between gap-sm">
        <h2 id={headingId} className="text-label-lg text-fg">
          Recent activity
        </h2>
        <Link to="/activity" className="text-label-md text-accent-text underline underline-offset-2">
          See all activity
        </Link>
      </div>
      {running ? <p className="text-body-sm text-fg-muted">{PAUSED}</p> : null}
      {recent.data && rows.length === 0 ? (
        <EmptyState
          message="No transactions yet. Top up to add money to this account."
          action={
            <Link to="/topup" className={buttonClasses("secondary")}>
              Top up
            </Link>
          }
        />
      ) : (
        <DataTable
          caption="Recent activity"
          columns={historyColumns}
          rows={rows}
          rowKey={(row) => row.id}
          state={recent.data ? "ready" : recent.isError ? "error" : "loading"}
          emptyMessage="No transactions yet."
          errorMessage="Can't load recent activity. Try again in a moment."
          skeletonRows={5}
        />
      )}
    </section>
  );
};

/** SCREENS.md 4.1: balance, this month's totals and the two main actions. */
export const HomePage = () => {
  const { accountId, account } = useRequiredAccount();
  const balance = useDisplayedBalance(accountId);
  return (
    <div className="mx-auto flex max-w-table flex-col gap-lg">
      <div>
        <PageHeader title="Home" />
        <div className="-mt-md flex flex-wrap items-center gap-sm text-body-md text-fg">
          {account ? <span>{account.owner_name}</span> : <Skeleton className="h-5 w-40" />}
          <IdText id={accountId} name="Account ID" />
        </div>
      </div>
      <BalanceCard balance={balance.balance} asOf={balance.asOf} loading={balance.loading} status={balance.status} />
      <Actions />
      <MonthCard accountId={accountId} />
      <RecentActivity accountId={accountId} />
    </div>
  );
};
