import type { QueryClient } from "@tanstack/react-query";
import type { components } from "../api/schema";
import type { ApiClient } from "../lib/api";
import { runRead } from "../lib/reads";

export type Account = components["schemas"]["Account"];
export type ServiceName = components["schemas"]["ServiceName"];

/** Query keys share a prefix per account, so one invalidation refreshes every read of it. */
export const queryKeys = {
  accounts: () => ["accounts"] as const,
  accountSearch: (q: string) => ["accounts", "search", q] as const,
  account: (id: string) => ["account", id] as const,
  unread: (accountId: string) => ["notifications", accountId, "unread"] as const,
  loadgen: () => ["loadgen"] as const,
  balance: (accountId: string) => ["balance", accountId] as const,
  history: (accountId: string, filter: "all" | "in" | "out", cursor: string | null, limit: number) => ["history", accountId, filter, cursor, limit] as const,
  summary: (accountId: string, month: string) => ["summary", accountId, month] as const,
  recipients: (accountId: string) => ["recipients", accountId] as const,
  transaction: (id: string) => ["transaction", id] as const,
  transactionPrimary: (id: string) => ["transaction-primary", id] as const,
  notifications: (accountId: string, cursor: string | null) => ["notifications", accountId, "page", cursor] as const,
  serviceStatus: (service: ServiceName) => ["status", service] as const,
};

/** A2 on the primary: does this account exist? */
export const readAccount = (api: ApiClient, id: string): Promise<Account> =>
  runRead({ method: "GET", path: `/api/accounts/${id}` }, () => api.GET("/api/accounts/{account_id}", { params: { path: { account_id: id } } }));

/** Q1: the first 50 accounts, for the picker (SCREENS.md 1.8). */
export const readAccounts = (api: ApiClient) =>
  runRead({ method: "GET", path: "/api/query/accounts?limit=50" }, () => api.GET("/api/query/accounts", { params: { query: { limit: 50 } } }));

/** Q1 with q: up to 50 accounts whose name contains q, ignoring case (Find account). */
export const readAccountSearch = (api: ApiClient, q: string) =>
  runRead({ method: "GET", path: `/api/query/accounts?limit=50&q=${encodeURIComponent(q)}` }, () =>
    api.GET("/api/query/accounts", { params: { query: { limit: 50, q } } }),
  );

/** N2 with limit 1: only unread_count is used (G3). */
export const readUnreadCount = async (api: ApiClient, accountId: string): Promise<number> => {
  const page = await runRead({ method: "GET", path: `/api/notifications?account_id=${accountId}&limit=1` }, () =>
    api.GET("/api/notifications", { params: { query: { account_id: accountId, limit: 1 } } }),
  );
  return page.unread_count;
};

/** L1: never touches a database (G8), and the only request allowed during a run. */
export const readLoadgen = (api: ApiClient) => runRead({ method: "GET", path: "/api/loadgen/status" }, () => api.GET("/api/loadgen/status"));

/** Q2 on the replica: the balance shown on Home and as the send helper (SCREENS.md 1.7). */
export const readQueryAccount = (api: ApiClient, id: string): Promise<Account> =>
  runRead({ method: "GET", path: `/api/query/accounts/${id}` }, () => api.GET("/api/query/accounts/{account_id}", { params: { path: { account_id: id } } }));

export type HistoryQuery = { direction: "in" | "out" | null; cursor: string | null; limit: number };

/** Q3: history on the replica (G2, G10). Null parameters are left out of the query string. */
export const readHistory = (api: ApiClient, accountId: string, { direction, cursor, limit }: HistoryQuery) => {
  const query = { limit, ...(direction ? { direction } : {}), ...(cursor ? { cursor } : {}) };
  const search = new URLSearchParams({ limit: String(limit), ...(direction ? { direction } : {}), ...(cursor ? { cursor } : {}) });
  return runRead({ method: "GET", path: `/api/query/accounts/${accountId}/transactions?${search.toString()}` }, () =>
    api.GET("/api/query/accounts/{account_id}/transactions", { params: { path: { account_id: accountId }, query } }),
  );
};

/** Q5: money in and money out for one month, in Malaysia time (G5, G10). */
export const readSummary = (api: ApiClient, accountId: string, month: string) =>
  runRead({ method: "GET", path: `/api/query/accounts/${accountId}/summary?month=${month}` }, () =>
    api.GET("/api/query/accounts/{account_id}/summary", { params: { path: { account_id: accountId }, query: { month } } }),
  );

/** Q7: the 5 most recent recipients, as chips on /send. */
export const readRecipients = (api: ApiClient, accountId: string) =>
  runRead({ method: "GET", path: `/api/query/accounts/${accountId}/recipients?limit=5` }, () =>
    api.GET("/api/query/accounts/{account_id}/recipients", { params: { path: { account_id: accountId }, query: { limit: 5 } } }),
  );

/**
 * After a write: every read of this account is stale. While frozen the queries are disabled,
 * so invalidating only marks them; they fetch once when the run ends (SCREENS.md 1.6).
 */
export const invalidateAccountReads = async (queryClient: QueryClient, accountId: string): Promise<void> => {
  await Promise.all(["balance", "history", "summary", "recipients", "notifications"].map((prefix) => queryClient.invalidateQueries({ queryKey: [prefix, accountId] })));
};

/** Q4: one transaction from the replica (search, receipt). */
export const readTransaction = (api: ApiClient, id: string) =>
  runRead({ method: "GET", path: `/api/query/transactions/${id}` }, () =>
    api.GET("/api/query/transactions/{transaction_id}", { params: { path: { transaction_id: id } } }),
  );

/**
 * T3 as a read, for a receipt of an unknown session attempt (SCREENS.md 4.5). It asks the
 * primary, because a lagging replica would wrongly say "not found" (SCREENS.md 2.1.2).
 */
export const readTransactionPrimary = (api: ApiClient, id: string) =>
  runRead({ method: "GET", path: `/api/transactions/${id}` }, () => api.GET("/api/transactions/{transaction_id}", { params: { path: { transaction_id: id } } }));

/** N2: one page of notifications for the account, newest first. */
export const readNotifications = (api: ApiClient, accountId: string, cursor: string | null) => {
  const query = { account_id: accountId, limit: 20, ...(cursor ? { cursor } : {}) };
  return runRead({ method: "GET", path: `/api/notifications?${new URLSearchParams({ ...query, limit: "20" }).toString()}` }, () =>
    api.GET("/api/notifications", { params: { query } }),
  );
};

/** S1: health and the database role one service sees (G7, G9). */
export const readServiceStatus = (api: ApiClient, service: ServiceName) =>
  runRead({ method: "GET", path: `/api/status/${service}` }, () => api.GET("/api/status/{service}", { params: { path: { service } } }));
