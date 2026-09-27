import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { isUuid } from "../lib/ids";
import { ReadError } from "../lib/reads";
import { readStorage, writeStorage } from "../lib/storage";
import { useApi } from "./ApiContext";
import { queryKeys, readAccount, type Account } from "./queries";
import { useWalletQuery } from "./useWalletQuery";

/** SCREENS.md 1.8: the active account survives reloads in localStorage. */
export const ACTIVE_ACCOUNT_KEY = "vl-active-account";

type ActiveAccountValue = { accountId: string | null; account: Account | undefined; setAccountId: (id: string | null) => void };

const ActiveAccountContext = createContext<ActiveAccountValue | null>(null);

const readSaved = (): string | null => {
  const saved = readStorage("local", ACTIVE_ACCOUNT_KEY);
  if (saved !== null && !isUuid(saved)) {
    console.warn(`Ignoring a saved active account that is not an ID: "${saved}"`);
    return null;
  }
  return saved;
};

export const ActiveAccountProvider = ({ children }: { children: ReactNode }) => {
  const api = useApi();
  const [accountId, setState] = useState<string | null>(readSaved);
  const setAccountId = useCallback((id: string | null) => {
    writeStorage("local", ACTIVE_ACCOUNT_KEY, id);
    setState(id);
  }, []);

  const query = useWalletQuery({
    queryKey: queryKeys.account(accountId ?? ""),
    queryFn: () => readAccount(api, accountId ?? ""),
    enabled: accountId !== null,
  });

  // Only a 404 from the primary proves the account is gone (for example after a reseed).
  // Any other failure keeps it: the check can run again later (CC-043).
  const missing = query.error instanceof ReadError && query.error.status === 404;
  useEffect(() => {
    if (!missing) return;
    console.warn("The saved active account no longer exists, so it was cleared");
    setAccountId(null);
  }, [missing, setAccountId]);

  const value = useMemo(() => ({ accountId, account: query.data, setAccountId }), [accountId, query.data, setAccountId]);
  return <ActiveAccountContext.Provider value={value}>{children}</ActiveAccountContext.Provider>;
};

export const useActiveAccount = (): ActiveAccountValue => {
  const value = useContext(ActiveAccountContext);
  if (!value) throw new Error("useActiveAccount needs ActiveAccountProvider");
  return value;
};

/** For pages under RequireAccount, where an active account always exists. */
export const useRequiredAccount = (): { accountId: string; account: Account | undefined } => {
  const { accountId, account } = useActiveAccount();
  if (accountId === null) throw new Error("useRequiredAccount used outside RequireAccount");
  return { accountId, account };
};
