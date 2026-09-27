import { QueryClientProvider } from "@tanstack/react-query";
import { useMemo, useState, type ReactNode } from "react";
import { ToastProvider } from "../components/feedback/Toast";
import { api, type ApiClient } from "../lib/api";
import { createQueryClient } from "../lib/queryClient";
import { ActiveAccountProvider } from "./activeAccount";
import { ApiContext } from "./ApiContext";
import { BalanceStoreProvider } from "./balances";
import { DEFAULT_INTERVALS, IntervalsContext, type Intervals } from "./AppConfig";
import { ConnectionContext, createConnectionStore } from "./connection";
import { RunStatusProvider } from "./runStatus";

export type AppProvidersProps = { client?: ApiClient; intervals?: Partial<Intervals>; children: ReactNode };

/** Everything the screens share, created once per app instance so each test starts clean. */
export const AppProviders = ({ client = api, intervals, children }: AppProvidersProps) => {
  const [connection] = useState(createConnectionStore);
  const [queryClient] = useState(() => createQueryClient(connection.hooks));
  const config = useMemo(() => ({ ...DEFAULT_INTERVALS, ...intervals }), [intervals]);
  return (
    <QueryClientProvider client={queryClient}>
      <ApiContext.Provider value={client}>
        <IntervalsContext.Provider value={config}>
          <ConnectionContext.Provider value={connection}>
            <ToastProvider>
              <RunStatusProvider>
                <ActiveAccountProvider>
                  <BalanceStoreProvider>{children}</BalanceStoreProvider>
                </ActiveAccountProvider>
              </RunStatusProvider>
            </ToastProvider>
          </ConnectionContext.Provider>
        </IntervalsContext.Provider>
      </ApiContext.Provider>
    </QueryClientProvider>
  );
};
