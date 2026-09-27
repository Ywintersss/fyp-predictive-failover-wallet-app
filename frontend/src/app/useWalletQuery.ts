import { useQuery, type QueryKey, type UseQueryResult } from "@tanstack/react-query";
import { useFrozen } from "./runStatus";

export type WalletQueryOptions<T> = {
  queryKey: QueryKey;
  queryFn: () => Promise<T>;
  enabled?: boolean;
  refetchInterval?: number;
  meta?: Record<string, unknown>;
};

/**
 * Every read in the app goes through here (guard test, CC-044). Critical: while frozen the
 * query is disabled and its poll stopped, so a run sees no request but L1 (SCREENS.md 1.6).
 * When the freeze lifts, a stale query fetches once on its own.
 */
export const useWalletQuery = <T>(options: WalletQueryOptions<T>): UseQueryResult<T, Error> => {
  const frozen = useFrozen();
  return useQuery({
    queryKey: options.queryKey,
    queryFn: options.queryFn,
    enabled: !frozen && (options.enabled ?? true),
    refetchInterval: frozen ? false : (options.refetchInterval ?? false),
    meta: options.meta,
  });
};
