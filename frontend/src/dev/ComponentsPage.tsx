import { Bell, Plus } from "lucide-react";
import { useId, useState, type ReactNode } from "react";
import { Button } from "../components/actions/Button";
import { IconButton } from "../components/actions/IconButton";
import { ThemeToggle } from "../components/actions/ThemeToggle";
import { AmountText } from "../components/data/AmountText";
import { Avatar } from "../components/data/Avatar";
import { BalanceCard } from "../components/data/BalanceCard";
import { Card } from "../components/data/Card";
import { DataTable, type Column } from "../components/data/DataTable";
import { DescriptionList } from "../components/data/DescriptionList";
import { IdText } from "../components/data/IdText";
import { StatusBadge } from "../components/data/StatusBadge";
import { Timestamp } from "../components/data/Timestamp";
import { Accordion } from "../components/disclosure/Accordion";
import { Dialog } from "../components/disclosure/Dialog";
import { DropdownMenu } from "../components/disclosure/DropdownMenu";
import { Popover } from "../components/disclosure/Popover";
import { Tabs } from "../components/disclosure/Tabs";
import { Tooltip } from "../components/disclosure/Tooltip";
import { ConnectionLostBanner } from "../components/failover/ConnectionLostBanner";
import { ErrorBoundaryPage } from "../components/failover/ErrorBoundaryPage";
import { RunLockBanner } from "../components/failover/RunLockBanner";
import { UnknownOutcome } from "../components/failover/UnknownOutcome";
import { EmptyState } from "../components/feedback/EmptyState";
import { InlineAlert } from "../components/feedback/InlineAlert";
import { ServiceHealthPanel } from "../components/feedback/ServiceHealthPanel";
import { Skeleton } from "../components/feedback/Skeleton";
import { Spinner } from "../components/feedback/Spinner";
import { useToast } from "../components/feedback/Toast";
import { AccountPicker } from "../components/forms/AccountPicker";
import { AmountInput } from "../components/forms/AmountInput";
import { Checkbox } from "../components/forms/Checkbox";
import { Field } from "../components/forms/Field";
import { Radio } from "../components/forms/Radio";
import { SegmentedControl } from "../components/forms/SegmentedControl";
import { Select } from "../components/forms/Select";
import { Switch } from "../components/forms/Switch";
import { TextInput } from "../components/forms/TextInput";
import { AppShell } from "../components/layout/AppShell";
import { Divider } from "../components/layout/Divider";
import { PageHeader } from "../components/layout/PageHeader";
import { Pagination } from "../components/layout/Pagination";

const ACCOUNT_A = "3f2a9c1e-0b6f-4a5b-9d51-3a2d7f6e81be";
const ACCOUNT_B = "7c1d2a3b-4e5f-4a6b-8c7d-9e0f1a2b3c4d";
const NOW = "2026-09-26T07:00:00Z";

type HistoryRow = { id: string; date: string; counterparty: string; reference: string; kind: "sent" | "received" | "topup"; amount: string };

const ROWS: HistoryRow[] = [
  { id: "1", date: NOW, counterparty: "Ben Lim", reference: "Lunch", kind: "sent", amount: "42.5000" },
  { id: "2", date: NOW, counterparty: "Aina Rahman", reference: "Rent share", kind: "received", amount: "650.0000" },
  { id: "3", date: NOW, counterparty: "Top-up", reference: "", kind: "topup", amount: "500.0000" },
];

const COLUMNS: Column<HistoryRow>[] = [
  { key: "date", header: "Date", cell: (row) => <Timestamp iso={row.date} /> },
  { key: "counterparty", header: "Counterparty", cell: (row) => row.counterparty },
  { key: "reference", header: "Reference", cell: (row) => row.reference || "None" },
  { key: "type", header: "Type", cell: (row) => <StatusBadge kind={row.kind} /> },
  {
    key: "amount",
    header: "Amount",
    align: "right",
    cell: (row) => <AmountText amount={row.amount} direction={row.kind === "sent" ? "out" : "in"} />,
  },
];

const Group = ({ title, children }: { title: string; children: ReactNode }) => {
  const headingId = useId();
  return (
    <section className="flex flex-col gap-md" aria-labelledby={headingId}>
      <h2 id={headingId} className="text-headline-sm text-fg">
        {title}
      </h2>
      {children}
    </section>
  );
};

const Row = ({ label, children }: { label: string; children: ReactNode }) => (
  <div className="flex flex-col gap-xs">
    <p className="text-label-sm text-fg-muted">{label}</p>
    <div className="flex flex-wrap items-center gap-sm">{children}</div>
  </div>
);

/** Dev-only review page (brief 7.1 step 11). Registered only when import.meta.env.DEV is true. */
const ComponentsPage = () => {
  const toast = useToast();
  const [amount, setAmount] = useState("");
  const [recipient, setRecipient] = useState("");
  const [tab, setTab] = useState("all");
  const [segment, setSegment] = useState<"all" | "in" | "out">("all");
  const [dialogOpen, setDialogOpen] = useState(false);

  return (
    <AppShell
      brand={<a href="/">Wallet</a>}
      nav={
        <ul className="flex gap-md text-label-md">
          <li><a href="/dev/components" aria-current="page" className="text-accent-text underline underline-offset-2">Components</a></li>
          <li><a href="/" className="text-fg">Home</a></li>
        </ul>
      }
      accountPicker={<AccountPicker aria-label="Active account" accounts={[{ id: ACCOUNT_A, ownerName: "Aina Rahman" }]} value={ACCOUNT_A} onChange={() => undefined} />}
      notifications={<IconButton label="Notifications, 2 unread" icon={Bell} />}
      themeToggle={<ThemeToggle />}
      banners={
        <>
          <RunLockBanner endsAt="2026-09-26T08:00:00Z" />
          <ConnectionLostBanner />
        </>
      }
    >
      <div className="flex flex-col gap-xl">
        <PageHeader title="Component review" description="Every Violet Ledger component in every state. Check both themes." />

        <Group title="Theme">
          <Row label="Theme toggle">
            <ThemeToggle />
          </Row>
        </Group>

        <Group title="Actions">
          {(["primary", "secondary", "ghost", "danger", "link"] as const).map((variant) => (
            <Row key={variant} label={`Button ${variant}`}>
              <Button variant={variant}>Send money</Button>
              <Button variant={variant} size="sm">Small</Button>
              <Button variant={variant} loading>Sending</Button>
              <Button variant={variant} disabled disabledReason="An experiment run is in progress.">Disabled</Button>
            </Row>
          ))}
          <Row label="Icon button">
            <IconButton label="Add" icon={Plus} />
            <IconButton label="Add (disabled)" icon={Plus} disabled />
          </Row>
        </Group>

        <Group title="Forms">
          <div className="grid max-w-form gap-md">
            <Field label="Owner name" helper="Up to 80 characters.">
              {(control) => <TextInput {...control} placeholder="Aina Rahman" />}
            </Field>
            <Field label="Owner name" error="Enter the owner's name.">
              {(control) => <TextInput {...control} />}
            </Field>
            <Field label="Reference" helper="Disabled example.">
              {(control) => <TextInput {...control} disabled value="Lunch" readOnly />}
            </Field>
            <Field label="Amount" helper="Max RM 10,000.00 per top-up">
              {(control) => <AmountInput {...control} value={amount} onValueChange={setAmount} />}
            </Field>
            <Field label="Amount" error="Not enough money in this account. Lower the amount or top up first.">
              {(control) => <AmountInput {...control} value="99999.00" onValueChange={() => undefined} />}
            </Field>
            <Field label="Currency" helper="Other currencies aren't available yet.">
              {(control) => (
                <Select {...control} disabled value="MYR" onChange={() => undefined}>
                  <option value="MYR">MYR</option>
                </Select>
              )}
            </Field>
            <Field label="Recipient">
              {(control) => (
                <AccountPicker
                  {...control}
                  accounts={[
                    { id: ACCOUNT_A, ownerName: "Aina Rahman" },
                    { id: ACCOUNT_B, ownerName: "Ben Lim" },
                  ]}
                  value={recipient}
                  onChange={setRecipient}
                />
              )}
            </Field>
          </div>
          <Row label="Checkbox, radio, switch">
            <Checkbox label="Remember this choice" defaultChecked />
            <Checkbox label="Disabled" disabled />
            <Radio name="dev-radio" label="Option A" defaultChecked />
            <Radio name="dev-radio" label="Option B" />
            <Switch label="Show debug detail" />
          </Row>
          <Row label="Segmented control">
            <SegmentedControl
              legend="Direction"
              name="dev-direction"
              value={segment}
              onChange={setSegment}
              options={[
                { value: "all", label: "All" },
                { value: "in", label: "Money in" },
                { value: "out", label: "Money out" },
              ]}
            />
          </Row>
        </Group>

        <Group title="Data display">
          <div className="grid gap-md sm:grid-cols-2">
            <BalanceCard balance="1250.0000" asOf={NOW} />
            <BalanceCard balance={null} asOf={null} loading />
            <BalanceCard balance="1250.0000" asOf={NOW} status="last-known" />
            <BalanceCard balance="1250.0000" asOf={NOW} status="paused" />
            <BalanceCard balance={null} asOf={null} />
            <Card>
              <p className="text-body-md">Plain card</p>
            </Card>
          </div>
          <DataTable caption="Recent activity" columns={COLUMNS} rows={ROWS} rowKey={(row) => row.id} state="ready" emptyMessage="No transactions yet" />
          <DataTable caption="Loading" columns={COLUMNS} rows={[]} rowKey={(row) => row.id} state="loading" emptyMessage="No transactions yet" />
          <DataTable caption="Empty" columns={COLUMNS} rows={[]} rowKey={(row) => row.id} state="ready" emptyMessage="No transactions yet" />
          <DataTable caption="Error" columns={COLUMNS} rows={[]} rowKey={(row) => row.id} state="error" emptyMessage="No transactions yet" />
          <Row label="Status badges">
            {(["sent", "received", "topup", "failed", "unknown"] as const).map((kind) => (
              <StatusBadge key={kind} kind={kind} />
            ))}
          </Row>
          <Row label="ID text, amounts, avatar, timestamp">
            <IdText id={ACCOUNT_A} name="Account ID" />
            <AmountText amount="250.0000" direction="in" />
            <AmountText amount="250.0000" direction="out" />
            <AmountText amount="1234567.8900" />
            <Avatar name="Aina Rahman" />
            <Timestamp iso={NOW} />
          </Row>
          <Card>
            <DescriptionList
              items={[
                { label: "Type", value: <StatusBadge kind="sent" /> },
                { label: "Amount", value: <AmountText amount="250.0000" direction="out" /> },
                { label: "From", value: "Aina Rahman" },
                { label: "To", value: "Ben Lim" },
                { label: "Transaction ID", value: <IdText id={ACCOUNT_B} name="Transaction ID" /> },
              ]}
            />
          </Card>
        </Group>

        <Group title="Disclosure">
          <Accordion summary="What does Status unknown mean?">
            <p>The request timed out, so the wallet can't tell whether money moved.</p>
          </Accordion>
          <Tabs
            label="Activity filter"
            value={tab}
            onChange={setTab}
            items={[
              { id: "all", label: "All", panel: <p>All rows</p> },
              { id: "in", label: "Money in", panel: <p>Received transfers and top-ups</p> },
              { id: "out", label: "Money out", panel: <p>Sent transfers</p> },
            ]}
          />
          <Row label="Dialog, dropdown, popover, tooltip">
            <Button onClick={() => setDialogOpen(true)}>Review</Button>
            <DropdownMenu label="More" items={[{ label: "Export CSV", onSelect: () => toast.show("Export started") }]} />
            <Popover label="About replica lag">
              <p>Balances come from a replica, which can be a moment behind.</p>
            </Popover>
            <Tooltip content="26 Sept 2026, 07:00:00 UTC">
              <button type="button" className="text-body-md text-accent-text underline underline-offset-2">
                Hover or focus me
              </button>
            </Tooltip>
          </Row>
          <Dialog
            open={dialogOpen}
            onClose={() => setDialogOpen(false)}
            title="Review transfer"
            footer={
              <>
                <Button variant="secondary" onClick={() => setDialogOpen(false)}>Back</Button>
                <Button onClick={() => setDialogOpen(false)}>Send RM 250.00</Button>
              </>
            }
          >
            <DescriptionList
              items={[
                { label: "From", value: "Aina Rahman" },
                { label: "To", value: "Ben Lim" },
                { label: "Amount", value: <AmountText amount="250.0000" /> },
              ]}
            />
          </Dialog>
        </Group>

        <Group title="Feedback">
          {(["info", "success", "warning", "danger"] as const).map((variant) => (
            <InlineAlert key={variant} variant={variant} title={`${variant[0]?.toUpperCase()}${variant.slice(1)} alert`}>
              <p>Body text explains what happened, then what to do next.</p>
            </InlineAlert>
          ))}
          <Row label="Toast, spinner, skeleton">
            <Button variant="secondary" onClick={() => toast.show("Account ID copied")}>Show toast</Button>
            <Spinner label="Loading" />
            <Skeleton className="h-5 w-48" />
          </Row>
          <EmptyState message="No notifications yet." />
          <ServiceHealthPanel
            rows={[
              { name: "Account", reachable: true, dbRole: "primary", latencyMs: 3, checkedAt: NOW },
              { name: "Query", reachable: true, dbRole: "replica", latencyMs: 5, checkedAt: NOW },
              { name: "Transaction", reachable: false, dbRole: "unknown", latencyMs: null, checkedAt: NOW },
              { name: "Load Generator", reachable: null, dbRole: "unknown", latencyMs: null, checkedAt: null },
            ]}
          />
        </Group>

        <Group title="Layout">
          <Row label="Pagination">
            <div className="w-full">
              <Pagination hasPrevious={false} hasNext onPrevious={() => undefined} onNext={() => undefined} />
            </div>
          </Row>
          <Divider />
          <p className="text-body-sm text-fg-muted">The app shell, page header and banners frame this page.</p>
        </Group>

        <Group title="Failover states">
          <UnknownOutcome transactionId={ACCOUNT_B} onCheckStatus={() => toast.show("Checking status")} />
          <UnknownOutcome transactionId={ACCOUNT_B} onCheckStatus={() => undefined} checking />
          <Card>
            <ErrorBoundaryPage error={new Error("Example failure")} onReload={() => undefined} showDetail titleAs="h2" />
          </Card>
        </Group>
      </div>
    </AppShell>
  );
};

export default ComponentsPage;
