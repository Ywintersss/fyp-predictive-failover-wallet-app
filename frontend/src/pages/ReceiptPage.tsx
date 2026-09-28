import { useEffect, type ReactNode } from "react";
import { Link, useLocation, useParams } from "react-router";
import { useRequiredAccount } from "../app/activeAccount";
import { useApi } from "../app/ApiContext";
import { queryKeys, readTransaction, readTransactionPrimary } from "../app/queries";
import { isReceiptLinkState } from "../app/receiptState";
import { useFreezeReason } from "../app/runStatus";
import { useWalletQuery } from "../app/useWalletQuery";
import { Button } from "../components/actions/Button";
import { AmountText } from "../components/data/AmountText";
import { DescriptionList } from "../components/data/DescriptionList";
import { IdText } from "../components/data/IdText";
import { StatusBadge } from "../components/data/StatusBadge";
import { Timestamp } from "../components/data/Timestamp";
import { InlineAlert } from "../components/feedback/InlineAlert";
import { Skeleton } from "../components/feedback/Skeleton";
import { PageHeader } from "../components/layout/PageHeader";
import type { Transaction } from "../lib/api";
import { isUuid } from "../lib/ids";
import { ReadError } from "../lib/reads";
import { NOT_SENT_MESSAGE } from "../outcome/messages";
import { upsertAttempt, useSessionAttempts } from "../outcome/sessionAttempts";

const NOT_FOUND = "No transaction with that ID.";

const Party = ({ name, id }: { name: string; id: string | null }) => (
  <span className="flex flex-wrap items-center gap-xs">
    <span>{name}</span>
    {id ? <IdText id={id} name="Account ID" /> : null}
  </span>
);

/** SCREENS.md 4.5 content: type, status, amount signed for the active account, parties, reference, time, ID. */
const ReceiptView = ({ transaction, accountId }: { transaction: Transaction; accountId: string }) => {
  const type = transaction.kind === "topup" ? "topup" : transaction.from_account_id === accountId ? "sent" : "received";
  const involved = transaction.from_account_id === accountId || transaction.to_account_id === accountId;
  return (
    <DescriptionList
      items={[
        { label: "Type", value: <StatusBadge kind={type} /> },
        { label: "Status", value: <StatusBadge kind="completed" /> },
        {
          label: "Amount",
          value: <AmountText amount={transaction.amount} direction={involved ? (type === "sent" ? "out" : "in") : undefined} className="text-metric-md" />,
        },
        { label: "From", value: transaction.from_account_id ? <Party name={transaction.from_name ?? "Unknown account"} id={transaction.from_account_id} /> : "Top-up" },
        { label: "To", value: <Party name={transaction.to_name} id={transaction.to_account_id} /> },
        { label: "Reference", value: transaction.reference ?? "None" },
        { label: "Time", value: <Timestamp iso={transaction.created_at} /> },
        { label: "Transaction ID", value: <IdText id={transaction.id} name="Transaction ID" /> },
      ]}
    />
  );
};

/**
 * SCREENS.md 4.5: route state from the outcome screen if present, otherwise Q4, and T3 for an
 * unknown session attempt. A Q4 404 for a transaction known to be sent means replica lag.
 */
export const ReceiptPage = () => {
  const api = useApi();
  const { id = "" } = useParams();
  const location = useLocation();
  const { accountId } = useRequiredAccount();
  const freezeReason = useFreezeReason();
  const attempts = useSessionAttempts(accountId);

  const valid = isUuid(id);
  const linkState = isReceiptLinkState(location.state) ? location.state : null;
  const fromState = linkState?.receipt?.id === id ? linkState.receipt : undefined;
  const attempt = attempts.find((item) => item.id === id && item.state === "unknown");
  const unknownAttempt = attempt !== undefined;

  const replica = useWalletQuery({ queryKey: queryKeys.transaction(id), queryFn: () => readTransaction(api, id), enabled: valid && !fromState && !unknownAttempt });
  const primary = useWalletQuery({
    queryKey: queryKeys.transactionPrimary(id),
    queryFn: () => readTransactionPrimary(api, id),
    enabled: valid && !fromState && unknownAttempt,
  });
  const source = unknownAttempt ? primary : replica;

  // CC-065: a T3 404 proves the attempt never committed, as Check status does, so the session
  // list marks it Not sent and its Send again carries the ID. Other failures prove nothing.
  const primaryNotFound = primary.error instanceof ReadError && primary.error.status === 404;
  useEffect(() => {
    if (attempt && primaryNotFound) upsertAttempt(accountId, { ...attempt, state: "not_sent", message: NOT_SENT_MESSAGE[attempt.kind] });
  }, [accountId, attempt, primaryNotFound]);
  const transaction = fromState ?? source.data;
  const notFound = source.error instanceof ReadError && source.error.status === 404;

  const checkAgain = (
    <Button variant="secondary" onClick={() => void source.refetch()} loading={source.isFetching} disabled={freezeReason !== null} disabledReason={freezeReason ?? undefined}>
      Check again
    </Button>
  );

  let body: ReactNode;
  if (!valid) body = <p className="text-body-md text-fg">{NOT_FOUND}</p>;
  else if (transaction) body = <ReceiptView transaction={transaction} accountId={accountId} />;
  else if (notFound && linkState?.knownSent && !unknownAttempt)
    body = (
      <InlineAlert variant="info" title="Not available yet" actions={checkAgain}>
        This receipt isn't available yet. The records are still catching up.
      </InlineAlert>
    );
  else if (notFound) body = <p className="text-body-md text-fg">{NOT_FOUND}</p>;
  else if (source.isError)
    body = (
      <InlineAlert variant="warning" title="Can't load this receipt" actions={checkAgain}>
        The service didn't answer. Try again in a moment.
      </InlineAlert>
    );
  else body = <Skeleton className="h-control-md w-full" />;

  return (
    <div className="mx-auto flex max-w-form flex-col gap-md">
      <PageHeader
        title="Receipt"
        action={
          <Link to="/activity" className="text-label-md text-accent-text underline underline-offset-2">
            Back to activity
          </Link>
        }
      />
      {body}
    </div>
  );
};
