import { Bell } from "lucide-react";
import { Link } from "react-router";
import { useActiveAccount } from "./activeAccount";
import { useApi } from "./ApiContext";
import { useIntervals } from "./AppConfig";
import { queryKeys, readUnreadCount } from "./queries";
import { useWalletQuery } from "./useWalletQuery";

/** Bell with the unread count (SCREENS.md 3.1), polled every 30s (SCREENS.md 1.5). */
export const NotificationBell = () => {
  const api = useApi();
  const { unreadMs } = useIntervals();
  const { accountId } = useActiveAccount();
  const unread = useWalletQuery({
    queryKey: queryKeys.unread(accountId ?? ""),
    queryFn: () => readUnreadCount(api, accountId ?? ""),
    enabled: accountId !== null,
    refetchInterval: unreadMs,
  });
  const count = unread.data ?? 0;
  return (
    <Link
      to="/notifications"
      aria-label={count > 0 ? `Notifications, ${count} unread` : "Notifications"}
      className="relative inline-flex size-control-md items-center justify-center rounded-md text-fg transition-colors duration-150 hover:bg-muted"
    >
      <Bell aria-hidden className="size-5" />
      {count > 0 ? (
        <span aria-hidden className="absolute top-1 right-1 min-w-5 rounded-full bg-accent px-1 text-center text-label-sm text-on-accent">
          {count > 99 ? "99+" : count}
        </span>
      ) : null}
    </Link>
  );
};
