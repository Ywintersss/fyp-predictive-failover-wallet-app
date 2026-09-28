import { useQueryClient } from "@tanstack/react-query";
import { Download } from "lucide-react";
import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router";
import { useRequiredAccount } from "../app/activeAccount";
import { useApi } from "../app/ApiContext";
import { historyColumns } from "../app/history";
import { queryKeys, readHistory, readTransaction } from "../app/queries";
import type { ReceiptLinkState } from "../app/receiptState";
import { useFreezeReason, useRunStatus } from "../app/runStatus";
import { SessionAttempts } from "../app/SessionAttempts";
import { useWalletQuery } from "../app/useWalletQuery";
import { Button, buttonClasses } from "../components/actions/Button";
import { DataTable } from "../components/data/DataTable";
import { Dialog } from "../components/disclosure/Dialog";
import { Tabs } from "../components/disclosure/Tabs";
import { Field } from "../components/forms/Field";
import { TextInput } from "../components/forms/TextInput";
import { PageHeader } from "../components/layout/PageHeader";
import { Pagination } from "../components/layout/Pagination";
import { isUuid } from "../lib/ids";
import { monthStart, todayKl } from "../lib/months";
import { ReadError } from "../lib/reads";

const PAGE_SIZE = 20;

/** SCREENS.md 4.4.3 and G10: All, Money in (received and top-ups), Money out (sent). */
const FILTERS = [
  { id: "all", label: "All", caption: "All transactions", direction: null, empty: "No transactions yet" },
  { id: "in", label: "Money in", caption: "Money in", direction: "in", empty: "No money in yet" },
  { id: "out", label: "Money out", caption: "Money out", direction: "out", empty: "No money out yet" },
] as const;
type Filter = (typeof FILTERS)[number];

/** One tab's table. Its cursor stack lives here, so a new tab starts again at page one. */
const HistoryPanel = ({ accountId, filter }: { accountId: string; filter: Filter }) => {
  const api = useApi();
  const { running } = useRunStatus();
  const freezeReason = useFreezeReason();
  const [cursors, setCursors] = useState<Array<string | null>>([null]);
  const cursor = cursors[cursors.length - 1] ?? null;
  const page = useWalletQuery({
    queryKey: queryKeys.history(accountId, filter.id, cursor, PAGE_SIZE),
    queryFn: () => readHistory(api, accountId, { direction: filter.direction, cursor, limit: PAGE_SIZE }),
  });
  const next = page.data?.next_cursor ?? null;
  return (
    <div className="flex flex-col gap-sm">
      {running ? <p className="text-body-sm text-fg-muted">Paused during experiment run</p> : null}
      <DataTable
        caption={filter.caption}
        columns={historyColumns}
        rows={page.data?.items ?? []}
        rowKey={(row) => row.id}
        state={page.data ? "ready" : page.isError ? "error" : "loading"}
        emptyMessage={filter.empty}
        errorMessage="Can't load this history. Try again in a moment."
        skeletonRows={5}
      />
      <Pagination
        hasPrevious={cursors.length > 1}
        hasNext={next !== null}
        disabledReason={freezeReason ?? undefined}
        onPrevious={() => setCursors((stack) => stack.slice(0, -1))}
        onNext={() => {
          if (next !== null) setCursors((stack) => [...stack, next]);
        }}
      />
    </div>
  );
};

/** Exact-ID search: opens the receipt through Q4 (SCREENS.md 4.4.4). */
const SearchForm = () => {
  const api = useApi();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const freezeReason = useFreezeReason();
  const [value, setValue] = useState("");
  const [error, setError] = useState<string | undefined>();
  const [searching, setSearching] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (freezeReason !== null) return;
    const id = value.trim();
    if (!isUuid(id)) {
      setError("Enter a full transaction ID.");
      return;
    }
    setSearching(true);
    try {
      const receipt = await queryClient.fetchQuery({ queryKey: queryKeys.transaction(id), queryFn: () => readTransaction(api, id) });
      setError(undefined);
      const state: ReceiptLinkState = { knownSent: true, receipt };
      void navigate(`/activity/${id}`, { state });
    } catch (caught) {
      const notFound = caught instanceof ReadError && caught.status === 404;
      if (!notFound) console.warn("Transaction search failed", caught);
      setError(notFound ? "No transaction with that ID." : "Can't search right now. Try again in a moment.");
    } finally {
      setSearching(false);
    }
  };

  return (
    <form role="search" onSubmit={(event) => void submit(event)} className="flex flex-col gap-sm">
      <Field label="Transaction ID" helper="Paste a full transaction ID." error={error}>
        {(control) => <TextInput {...control} type="search" value={value} onChange={(event) => setValue(event.target.value)} autoComplete="off" spellCheck={false} />}
      </Field>
      <div>
        <Button type="submit" variant="secondary" loading={searching} disabled={freezeReason !== null} disabledReason={freezeReason ?? undefined}>
          Open receipt
        </Button>
      </div>
    </form>
  );
};

/** A dialog with from and to dates; the download is a plain link to Q6 (SCREENS.md 4.4). */
const ExportControl = ({ accountId }: { accountId: string }) => {
  const freezeReason = useFreezeReason();
  const [open, setOpen] = useState(false);
  const today = todayKl(new Date());
  const [from, setFrom] = useState(monthStart(today.slice(0, 7)));
  const [to, setTo] = useState(today);
  const badRange = from === "" || to === "" || from > to;
  const href = `/api/query/accounts/${accountId}/export.csv?${new URLSearchParams({ from, to }).toString()}`;

  return (
    <>
      <Button variant="secondary" onClick={() => setOpen(true)}>
        <Download aria-hidden className="size-4" />
        Export CSV
      </Button>
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title="Export CSV"
        footer={
          <>
            <Button variant="secondary" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            {freezeReason !== null || badRange ? (
              <Button disabled disabledReason={freezeReason ?? undefined}>
                Download CSV
              </Button>
            ) : (
              <a href={href} download className={buttonClasses("primary")} onClick={() => setOpen(false)}>
                Download CSV
              </a>
            )}
          </>
        }
      >
        <p className="text-body-md text-fg-muted">Exports up to 10,000 rows. Narrow the dates if you need more.</p>
        <Field label="From">{(control) => <TextInput {...control} type="date" value={from} max={to} onChange={(event) => setFrom(event.target.value)} />}</Field>
        <Field label="To" error={from !== "" && to !== "" && from > to ? "The end date must be on or after the start date." : undefined}>
          {(control) => <TextInput {...control} type="date" value={to} min={from} onChange={(event) => setTo(event.target.value)} />}
        </Field>
      </Dialog>
    </>
  );
};

/** SCREENS.md 4.4: browse, search and export history. */
export const ActivityPage = () => {
  const { accountId } = useRequiredAccount();
  const [tab, setTab] = useState<string>("all");
  return (
    <div className="mx-auto flex max-w-table flex-col gap-lg">
      <PageHeader title="Activity" action={<ExportControl accountId={accountId} />} />
      <SessionAttempts accountId={accountId} />
      <SearchForm />
      <Tabs
        label="Filter transactions"
        value={tab}
        onChange={setTab}
        items={FILTERS.map((filter) => ({ id: filter.id, label: filter.label, panel: <HistoryPanel key={filter.id} accountId={accountId} filter={filter} /> }))}
      />
    </div>
  );
};
