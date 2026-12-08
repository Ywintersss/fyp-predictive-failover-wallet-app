import { useQueryClient } from "@tanstack/react-query";
import { useApi } from "../app/ApiContext";
import { useWalletQuery } from "../app/useWalletQuery";
import { ghostQuery } from "./client";
import type { GhostRun } from "./types";

export type GhostLoad = { ghost: GhostRun | null; failed: boolean };

/**
 * X7, one recorded run by ghost ID. Critical: it goes through useWalletQuery, so the read
 * freeze stops it (SCREENS 1.6 lets only L1, X1 and X2 through). The files are static, so a
 * ghost that has loaded is never asked for again: the query is turned off once its data is
 * cached, and switching "Compare with" back reads the cache. A failure is reported, not retried.
 */
export const useGhostRun = (ghostId: string): GhostLoad => {
  const api = useApi();
  const queryClient = useQueryClient();
  const options = ghostQuery(api, ghostId);
  const loaded = queryClient.getQueryData<GhostRun>(options.queryKey) !== undefined;
  const query = useWalletQuery({ ...options, enabled: !loaded });
  return { ghost: query.data ?? null, failed: query.isError };
};
