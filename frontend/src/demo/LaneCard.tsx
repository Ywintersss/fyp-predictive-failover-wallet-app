import { useId, useState, type FormEvent } from "react";
import { useDisplayedBalance } from "../app/balances";
import { useFreezeReason, useRunStatus } from "../app/runStatus";
import { Button } from "../components/actions/Button";
import { BalanceCard } from "../components/data/BalanceCard";
import { Card } from "../components/data/Card";
import { DataTable, type Column } from "../components/data/DataTable";
import { StatusBadge } from "../components/data/StatusBadge";
import { Timestamp } from "../components/data/Timestamp";
import { DebugDetails } from "../components/failover/DebugDetails";
import { AmountInput } from "../components/forms/AmountInput";
import { Field } from "../components/forms/Field";
import { Select } from "../components/forms/Select";
import { checkAmount, formatMoney } from "../lib/money";
import { readStorage, writeStorage } from "../lib/storage";
import { REASON } from "./controls";
import { LANE_ACCOUNT_STORAGE, useLaneAttempts, type LaneAttempt } from "./laneStore";
import { formatTInj } from "./phases";
import { useLane } from "./useLane";

/** One seed account (D374). The page builds these from B1's accounts.ts. */
export type LaneAccount = { id: string; label: string };

export type LaneCardProps = { accounts: readonly LaneAccount[]; injectedAt: string | null };

const savedAccount = (accounts: readonly LaneAccount[]): string => {
  const saved = readStorage("session", LANE_ACCOUNT_STORAGE);
  return accounts.find((account) => account.id === saved)?.id ?? accounts[0]?.id ?? "";
};

/** Seconds from injection for a lane attempt, when the injection is known. */
const fromInjection = (at: string, injectedAt: string | null): string => {
  if (injectedAt === null) return "";
  const delta = new Date(at).getTime() - new Date(injectedAt).getTime();
  return Number.isNaN(delta) ? "" : formatTInj(Math.round(delta / 100) / 10);
};

/** SCREENS 4.10 item 5: the presenter's and supervisors' own transfers during the run. */
export const LaneCard = ({ accounts, injectedAt }: LaneCardProps) => {
  const titleId = useId();
  const { running } = useRunStatus();
  const freezeReason = useFreezeReason();
  const [fromId, setFromId] = useState(() => savedAccount(accounts));
  const others = accounts.filter((account) => account.id !== fromId);
  const [toChoice, setToChoice] = useState<string | null>(null);
  const toId = others.some((account) => account.id === toChoice) ? (toChoice as string) : (others[0]?.id ?? "");
  const [amount, setAmount] = useState("1.00");
  const [amountError, setAmountError] = useState<string | null>(null);
  const balance = useDisplayedBalance(fromId);
  const attempts = useLaneAttempts();
  const lane = useLane();

  // Disabled during the read freeze; an evaluation run says so in SCREENS 4.10's words.
  const disabledReason = running ? REASON.evaluation : freezeReason;

  const chooseFrom = (id: string) => {
    setFromId(id);
    writeStorage("session", LANE_ACCOUNT_STORAGE, id);
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (disabledReason !== null || lane.sending) return;
    const checked = checkAmount(amount, { balance: balance.balance });
    if (!checked.ok) {
      setAmountError(checked.message);
      return;
    }
    setAmountError(null);
    const to = accounts.find((account) => account.id === toId);
    if (!to) {
      console.error("Demo lane: no account to send to");
      return;
    }
    void lane.send({ fromId, toId: to.id, toLabel: to.label, amount: checked.apiAmount });
  };

  const columns: Column<LaneAttempt>[] = [
    { key: "time", header: "Time", cell: (row) => <Timestamp iso={row.at} /> },
    { key: "inj", header: "From fault", cell: (row) => <span className="tabular-nums">{fromInjection(row.at, injectedAt)}</span>, align: "right" },
    { key: "to", header: "To", cell: (row) => row.toLabel },
    { key: "amount", header: "Amount", cell: (row) => <span className="tabular-nums">{formatMoney(row.amount)}</span>, align: "right" },
    {
      key: "outcome",
      header: "Outcome",
      cell: (row) => (
        <div className="flex flex-col items-start gap-xs">
          <StatusBadge kind={row.state} />
          {row.message ? <span className="text-body-sm text-fg-muted">{row.message}</span> : null}
          {row.state === "unknown" ? (
            <Button
              variant="secondary"
              size="sm"
              loading={lane.checking.has(row.id)}
              disabled={disabledReason !== null}
              onClick={() => void lane.check(row)}
            >
              Check status
            </Button>
          ) : null}
          {row.debug ? <DebugDetails debug={row.debug} /> : null}
        </div>
      ),
    },
    { key: "elapsed", header: "Elapsed", cell: (row) => <span className="tabular-nums">{row.elapsedMs} ms</span>, align: "right" },
  ];

  return (
    <Card aria-labelledby={titleId} className="flex flex-col gap-md">
      <h2 id={titleId} className="text-label-lg text-fg">
        Your transfers
      </h2>
      <p className="text-body-sm text-fg-muted">Your transfers go through the same services as the load, so they fail when the load fails.</p>
      <BalanceCard balance={balance.balance} asOf={balance.asOf} loading={balance.loading} status={balance.status} />
      <form onSubmit={submit} className="flex flex-wrap items-end gap-sm" noValidate>
        <Field label="Your account">
          {(control) => (
            <Select {...control} value={fromId} onChange={(event) => chooseFrom(event.target.value)}>
              {accounts.map((account) => (
                <option key={account.id} value={account.id}>
                  {account.label}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label="Send to">
          {(control) => (
            <Select {...control} value={toId} onChange={(event) => setToChoice(event.target.value)}>
              {others.map((account) => (
                <option key={account.id} value={account.id}>
                  {account.label}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label="Amount" error={amountError ?? undefined}>
          {(control) => <AmountInput {...control} value={amount} onValueChange={setAmount} />}
        </Field>
        <Button type="submit" variant="secondary" loading={lane.sending} disabled={disabledReason !== null} disabledReason={disabledReason ?? undefined}>
          Send
        </Button>
      </form>
      <DataTable
        caption="Your transfer attempts"
        columns={columns}
        rows={attempts}
        rowKey={(row) => row.id}
        state="ready"
        emptyMessage="No transfers from this browser yet."
      />
    </Card>
  );
};
