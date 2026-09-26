import { QueryClient } from "@tanstack/react-query";

/** No automatic retries anywhere (brief rule 2). A retry would hide a failover from the user and the measurement. */
export const createQueryClient = (): QueryClient =>
  new QueryClient({
    defaultOptions: {
      queries: { retry: false, refetchOnWindowFocus: false },
      mutations: { retry: false },
    },
  });
