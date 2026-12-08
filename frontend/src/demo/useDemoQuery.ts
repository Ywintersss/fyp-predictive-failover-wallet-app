import { useQuery, type QueryKey, type UseQueryResult } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { useApi } from "../app/ApiContext";
import type { ApiClient } from "../lib/api";
import { ReadError, runRead } from "../lib/reads";
import { useDemoIntervals } from "./config";
import { applyFeed, demoQueryKeys, EMPTY_LIVE, LIVE_PHASES, type DemoConnection, type HeldLive } from "./polls";
import type { DemoStatus, LiveFeed } from "./types";

/**
 * The only file that sends X1 and X2 (SCREENS 1.5), and the one direct useQuery in the demo
 * package. Critical, and the reason it is not useWalletQuery: X1 and X2 are the two demo reads
 * SCREENS 1.6 lets through the read freeze, so nothing here reads it. Every other demo request
 * (X3 to X7) lives in client.ts and is stopped by the freeze in the file that sends it.
 * `tracksConnection: false` keeps these failures out of the connection-lost banner (SCREENS 3).
 * Polls pause while the tab is hidden (refetchIntervalInBackground stays false). No retry.
 */
const useDemoQuery = <T>(queryKey: QueryKey, queryFn: () => Promise<T>, enabled: boolean, refetchInterval: number | false): UseQueryResult<T, Error> =>
  useQuery({ queryKey, queryFn, enabled, refetchInterval, meta: { tracksConnection: false } });

/** X1. Throws ReadError on any failure. */
const statusRequest = (api: ApiClient): Promise<DemoStatus> => runRead({ method: "GET", path: "/api/demo/status" }, () => api.GET("/api/demo/status"));

/** X2. after_s is omitted while the page holds no second of this run (SCREENS 1.5). */
const liveRequest = (api: ApiClient, afterS: number | null): Promise<LiveFeed> =>
  afterS === null
    ? runRead({ method: "GET", path: "/api/demo/live" }, () => api.GET("/api/demo/live"))
    : runRead({ method: "GET", path: `/api/demo/live?after_s=${afterS}` }, () => api.GET("/api/demo/live", { params: { query: { after_s: afterS } } }));

/** X1 every second on /demo. A failed poll never counts as idle (DESIGN 13 item 10). */
export const useDemoStatus = (): { status: DemoStatus | null; connection: DemoConnection } => {
  const api = useApi();
  const { statusMs } = useDemoIntervals();
  const query = useDemoQuery(demoQueryKeys.status(), () => statusRequest(api), true, statusMs);
  const status = query.data ?? null;
  const connection: DemoConnection = query.isError ? "lost" : status === null ? "connecting" : "ok";
  return { status, connection };
};

const isNotRunning = (error: unknown): boolean => error instanceof ReadError && error.status === 404 && error.code === "DEMO_NOT_RUNNING";

/**
 * X2 every second while X1's phase is warming_up to reporting. Critical: the page keeps the
 * run's seconds after the API starts answering 404 (plan 11.4 fact 3), and clears them only
 * when a new run_id appears. A 404 DEMO_NOT_RUNNING at a phase edge is ignored.
 */
export const useLiveFeed = (status: DemoStatus | null): HeldLive => {
  const api = useApi();
  const { liveMs } = useDemoIntervals();
  const [held, setHeld] = useState<HeldLive>(EMPTY_LIVE);
  const statusRunId = status?.run_id ?? null;
  const heldRef = useRef(held);
  const runRef = useRef(statusRunId);
  useEffect(() => {
    heldRef.current = held;
    runRef.current = statusRunId;
  });

  // A new run in X1: the old run's seconds go.
  useEffect(() => {
    if (statusRunId !== null && held.runId !== null && statusRunId !== held.runId) setHeld(EMPTY_LIVE);
  }, [statusRunId, held.runId]);

  const enabled = status !== null && LIVE_PHASES.has(status.phase);
  const query = useDemoQuery(
    demoQueryKeys.live(statusRunId),
    async (): Promise<LiveFeed | null> => {
      const current = heldRef.current;
      const newest = current.seconds[current.seconds.length - 1];
      // after_s only for seconds of the run X1 reports, so a new run is read from its start.
      const afterS = newest !== undefined && current.runId === runRef.current ? newest.t_s : null;
      try {
        return await liveRequest(api, afterS);
      } catch (error) {
        if (isNotRunning(error)) return null;
        throw error;
      }
    },
    enabled,
    enabled ? liveMs : false,
  );

  const feed = query.data;
  useEffect(() => {
    if (feed) setHeld((current) => applyFeed(current, feed));
  }, [feed, query.dataUpdatedAt]);

  return held;
};
