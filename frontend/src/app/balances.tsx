import { createContext, useContext, useState, useSyncExternalStore, type ReactNode } from "react";
import { compareInstants } from "../lib/instants";
import { useApi } from "./ApiContext";
import { queryKeys, readQueryAccount } from "./queries";
import { useRunStatus } from "./runStatus";
import { useWalletQuery } from "./useWalletQuery";

export type KnownBalance = { balance: string; updatedAt: string };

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
      store.record(accountId, { balance: account.balance, updatedAt: account.updated_at });
      return account;
    },
  });
  const known = useSyncExternalStore(store.subscribe, () => store.get(accountId));
  const status = running ? "paused" : query.isError && known ? "last-known" : "live";
  return {
    balance: known?.balance ?? null,
    asOf: known?.updatedAt ?? null,
    status,
    loading: known === undefined && query.isPending,
  };
};
