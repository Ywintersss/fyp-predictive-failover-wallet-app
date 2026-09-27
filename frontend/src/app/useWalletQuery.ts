import { useQuery, type QueryKey, type UseQueryResult } from "@tanstack/react-query";

export type WalletQueryOptions<T> = {
  queryKey: QueryKey;
  queryFn: () => Promise<T>;
  enabled?: boolean;
  refetchInterval?: number;
  meta?: Record<string, unknown>;
};

/** Every read in the app goes through here. Task 5 adds the read freeze (SCREENS.md 1.6). */
export const useWalletQuery = <T>(options: WalletQueryOptions<T>): UseQueryResult<T, Error> =>
  useQuery({
    queryKey: options.queryKey,
    queryFn: options.queryFn,
    enabled: options.enabled ?? true,
    refetchInterval: options.refetchInterval ?? false,
    meta: options.meta,
  });
