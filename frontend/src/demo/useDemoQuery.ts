import { useQuery, type QueryKey, type UseQueryResult } from "@tanstack/react-query";

export type DemoQueryOptions<T> = {
  queryKey: QueryKey;
  queryFn: () => Promise<T>;
  enabled: boolean;
  refetchInterval: number | false;
};

/**
 * The one direct useQuery in the demo package, used only by X1 and X2 (SCREENS 1.5).
 * Critical, and the reason it is not useWalletQuery: it never reads the read freeze, so the
 * console stays current during any run, and `tracksConnection: false` keeps its failures out
 * of the connection-lost banner (SCREENS 3). It still pauses while the tab is hidden, because
 * refetchIntervalInBackground keeps TanStack's default of false. No retry (queryClient.ts).
 */
export const useDemoQuery = <T>({ queryKey, queryFn, enabled, refetchInterval }: DemoQueryOptions<T>): UseQueryResult<T, Error> =>
  useQuery({
    queryKey,
    queryFn,
    enabled,
    refetchInterval,
    meta: { tracksConnection: false },
  });
