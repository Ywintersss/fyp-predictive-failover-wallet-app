import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Link } from "react-router";
import { useRequiredAccount } from "../app/activeAccount";
import { useApi } from "../app/ApiContext";
import { queryKeys, readNotifications } from "../app/queries";
import type { ReceiptLinkState } from "../app/receiptState";
import { useFreezeReason, useRunStatus } from "../app/runStatus";
import { useWalletQuery } from "../app/useWalletQuery";
import { Button } from "../components/actions/Button";
import { AmountText } from "../components/data/AmountText";
import { EmptyState } from "../components/feedback/EmptyState";
import { InlineAlert } from "../components/feedback/InlineAlert";
import { Skeleton } from "../components/feedback/Skeleton";
import { useToast } from "../components/feedback/Toast";
import { PageHeader } from "../components/layout/PageHeader";
import { Pagination } from "../components/layout/Pagination";
import { runRead } from "../lib/reads";
import { formatRelative } from "../lib/relativeTime";

const RECEIPT_STATE: ReceiptLinkState = { knownSent: true };
const utc = new Intl.DateTimeFormat("en-MY", { dateStyle: "medium", timeStyle: "medium", timeZone: "UTC" });

/** UTC tooltip (SCREENS.md 1.3.2). format() throws on an invalid date, so check first. */
const utcTitle = (iso: string): string | undefined => {
  const time = Date.parse(iso);
  return Number.isNaN(time) ? undefined : `${utc.format(new Date(time))} UTC`;
};

/** SCREENS.md 4.6: transfer notices for the active account. Opening the page marks nothing read. */
export const NotificationsPage = () => {
  const api = useApi();
  const queryClient = useQueryClient();
  const toast = useToast();
  const { accountId } = useRequiredAccount();
  const freezeReason = useFreezeReason();
  const { running } = useRunStatus();
  const [cursors, setCursors] = useState<Array<string | null>>([null]);
  const cursor = cursors[cursors.length - 1] ?? null;
  const page = useWalletQuery({ queryKey: queryKeys.notifications(accountId, cursor), queryFn: () => readNotifications(api, accountId, cursor) });
  const items = page.data?.items ?? [];
  const newest = items[0];
  const next = page.data?.next_cursor ?? null;

  // N3 with the newest notification ID shown (SCREENS.md 4.6).
  const markRead = useMutation({
    mutationFn: (upToId: string) =>
      runRead({ method: "POST", path: "/api/notifications/read" }, () => api.POST("/api/notifications/read", { body: { account_id: accountId, up_to_id: upToId } })),
    onSuccess: () => {
      toast.show("Notifications marked as read");
      void queryClient.invalidateQueries({ queryKey: ["notifications", accountId] });
    },
    onError: (error) => console.warn("Mark all as read failed", error),
  });

  const hasUnread = items.some((item) => !item.read);
  const reason = freezeReason ?? (page.data && !hasUnread ? "No unread notifications." : undefined);
  const now = new Date();

  return (
    <div className="mx-auto flex max-w-form flex-col gap-md">
      <PageHeader
        title="Notifications"
        action={
          <Button
            variant="secondary"
            loading={markRead.isPending}
            disabled={!newest || !hasUnread || freezeReason !== null}
            disabledReason={reason}
            onClick={() => {
              if (newest) markRead.mutate(newest.id);
            }}
          >
            Mark all as read
          </Button>
        }
      />
      {markRead.isError ? (
        <InlineAlert variant="danger" title="Can't mark notifications as read" announce>
          The service didn't answer. Try again in a moment.
        </InlineAlert>
      ) : null}
      {running ? <p className="text-body-sm text-fg-muted">Paused during experiment run</p> : null}
      {page.data && items.length === 0 ? (
        <EmptyState message="No notifications yet." />
      ) : page.data ? (
        <ul aria-label="Notifications" className="flex flex-col divide-y divide-border rounded-lg border border-border bg-surface">
          {items.map((item) => (
            <li key={item.id}>
              <Link to={`/activity/${item.transaction_id}`} state={RECEIPT_STATE} className="flex items-start gap-sm p-md transition-colors duration-150 hover:bg-muted">
                <span className="mt-2 flex size-2 shrink-0">{item.read ? null : <span aria-hidden className="size-2 rounded-full bg-accent" />}</span>
                <span className="flex min-w-0 flex-1 flex-col gap-xs">
                  <span className="text-body-md text-fg">
                    {item.read ? null : <span className="sr-only">Unread. </span>}
                    {item.message}
                  </span>
                  <time dateTime={item.created_at} title={utcTitle(item.created_at)} className="text-body-sm text-fg-muted">
                    {formatRelative(item.created_at, now)}
                  </time>
                </span>
                <AmountText amount={item.amount} direction="in" />
              </Link>
            </li>
          ))}
        </ul>
      ) : page.isError ? (
        <InlineAlert variant="warning" title="Can't load notifications">
          The service didn't answer. Try again in a moment.
        </InlineAlert>
      ) : (
        <Skeleton className="h-control-md w-full" />
      )}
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
