import { QueryCache, QueryClient, type QueryMeta } from "@tanstack/react-query";

export type ReadHooks = {
  onReadError?: (error: unknown, meta: QueryMeta | undefined) => void;
  onReadSuccess?: (meta: QueryMeta | undefined) => void;
};

/**
 * No automatic retries anywhere (brief rule 2). A retry would hide a failover from the user
 * and the measurement. The cache hooks feed the connection-lost banner (SCREENS.md 3).
 */
export const createQueryClient = (hooks: ReadHooks = {}): QueryClient =>
  new QueryClient({
    queryCache: new QueryCache({
      onError: (error, query) => hooks.onReadError?.(error, query.meta),
      onSuccess: (_data, query) => hooks.onReadSuccess?.(query.meta),
    }),
    defaultOptions: {
      queries: { retry: false, refetchOnWindowFocus: false, refetchOnReconnect: false },
      mutations: { retry: false },
    },
  });
