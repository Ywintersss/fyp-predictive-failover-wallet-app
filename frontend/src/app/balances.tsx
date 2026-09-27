import { createContext, useContext, useState, useSyncExternalStore, type ReactNode } from "react";
import { compareInstants, instantToNanos } from "../lib/instants";
import { apiMoneyToSen } from "../lib/money";
import { useApi } from "./ApiContext";
import { queryKeys, readQueryAccount } from "./queries";
import { useRunStatus } from "./runStatus";
import { useWalletQuery } from "./useWalletQuery";

export type KnownBalance = { balance: string; updatedAt: string };

/** A Q2 answer whose balance or updated_at cannot be read. It goes to the route error boundary. */
export class MalformedBalanceError extends Error {
  constructor(accountId: string) {
    super(`Account ${accountId} came back with a malformed balance or updated_at`);
    this.name = "MalformedBalanceError";
  }
}

/** True when both fields parse. Critical: a malformed value must never reach the store (review #1). */
const isWellFormed = ({ balance, updatedAt }: KnownBalance): boolean => {
  try {
    apiMoneyToSen(balance);
    instantToNanos(updatedAt);
    return true;
  } catch (error) {
    console.error("Read-your-writes: a malformed balance was not stored", error);
    return false;
  }
};

/**
 * SCREENS.md 1.7.4: a read with an older updated_at than the stored one is ignored. Equal
 * times are the same committed state, so the newer arrival is fine.
 */
export const newerOf = (known: KnownBalance | undefined, candidate: KnownBalance): KnownBalance => {
  if (known === undefined) return candidate;
  try {
    return compareInstants(candidate.updatedAt, known.updatedAt) >= 0 ? candidate : known;
  } catch (error) {
    console.error("Read-your-writes: a balance had a malformed updated_at, so it was ignored", error);
    return known;
  }
};

/** The newest known { balance, updated_at } per account (SCREENS.md 1.7.1), from writes and reads alike. */
export const createBalanceStore = () => {
  const balances = new Map<string, KnownBalance>();
  const listeners = new Set<() => void>();
  return {
    get: (accountId: string): KnownBalance | undefined => balances.get(accountId),
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    record: (accountId: string, candidate: KnownBalance): void => {
      if (!isWellFormed(candidate)) return;
      const current = balances.get(accountId);
      const next = newerOf(current, candidate);
      if (next === current) return;
      balances.set(accountId, next);
      listeners.forEach((listener) => listener());
    },
  };
};

export type BalanceStore = ReturnType<typeof createBalanceStore>;

const BalanceStoreContext = createContext<BalanceStore | null>(null);

export const BalanceStoreProvider = ({ children }: { children: ReactNode }) => {
  const [store] = useState(createBalanceStore);
  return <BalanceStoreContext.Provider value={store}>{children}</BalanceStoreContext.Provider>;
};

export const useBalanceStore = (): BalanceStore => {
  const store = useContext(BalanceStoreContext);
  if (!store) throw new Error("useBalanceStore needs AppProviders");
  return store;
};

export type DisplayedBalance = { balance: string | null; asOf: string | null; status: "live" | "last-known" | "paused"; loading: boolean };

/** Q2 filtered through the store, in the shape BalanceCard takes (SCREENS.md 4.1 states). */
export const useDisplayedBalance = (accountId: string): DisplayedBalance => {
  const api = useApi();
  const store = useBalanceStore();
  const { running } = useRunStatus();
  const query = useWalletQuery({
    queryKey: queryKeys.balance(accountId),
    queryFn: async () => {
      const account = await readQueryAccount(api, accountId);
      const candidate = { balance: account.balance, updatedAt: account.updated_at };
      if (!isWellFormed(candidate)) throw new MalformedBalanceError(accountId);
      store.record(accountId, candidate);
      return account;
    },
  });
  // CC-040: malformed money reaches the route error boundary. The store never holds it, and on
  // the next mount the errored query refetches first, so a healthy API recovers without a reload.
  if (query.error instanceof MalformedBalanceError) throw query.error;
  const known = useSyncExternalStore(store.subscribe, () => store.get(accountId));
  const status = running ? "paused" : query.isError && known ? "last-known" : "live";
  return {
    balance: known?.balance ?? null,
    asOf: known?.updatedAt ?? null,
    status,
    loading: known === undefined && query.isPending,
  };
};

/**
 * The balance a sent panel may call "New balance": the write's own value when it is readable,
 * otherwise the store's value only if it is at least as new as the transaction (review #3).
 * A pre-write value is never presented as the new balance.
 */
export const newBalanceAfter = (balanceAfter: string | null, committedAt: string, shown: DisplayedBalance): string | null => {
  if (balanceAfter !== null && isWellFormed({ balance: balanceAfter, updatedAt: committedAt })) return balanceAfter;
  if (shown.balance === null || shown.asOf === null) return null;
  try {
    return compareInstants(shown.asOf, committedAt) >= 0 ? shown.balance : null;
  } catch (error) {
    console.error("New balance: the transaction time is malformed", error);
    return null;
  }
};
