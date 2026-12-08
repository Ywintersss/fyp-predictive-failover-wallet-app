import { useEffect, useRef, useState } from "react";
import { useApi } from "../app/ApiContext";
import { ReadError } from "../lib/reads";
import { readDemoLive, readDemoStatus } from "./client";
import { useDemoIntervals } from "./config";
import type { DemoPhase, DemoStatus, LiveFeed, LiveSample, LiveSecond } from "./types";
import { useDemoQuery } from "./useDemoQuery";

export const demoQueryKeys = {
  status: () => ["demo", "status"] as const,
  live: (runId: string | null) => ["demo", "live", runId] as const,
};

/** connecting: X1 has not answered since entry. lost: the newest X1 failed (the last state stays). */
export type DemoConnection = "connecting" | "ok" | "lost";

/** X1 every second on /demo (SCREENS 1.5). A failed poll never counts as idle (DESIGN 13 item 10). */
export const useDemoStatus = (): { status: DemoStatus | null; connection: DemoConnection } => {
  const api = useApi();
  const { statusMs } = useDemoIntervals();
  const query = useDemoQuery({ queryKey: demoQueryKeys.status(), queryFn: () => readDemoStatus(api), enabled: true, refetchInterval: statusMs });
  const status = query.data ?? null;
  const connection: DemoConnection = query.isError ? "lost" : status === null ? "connecting" : "ok";
  return { status, connection };
};

/** X2 runs only in these phases (SCREENS 1.5); the API refuses it outside them anyway. */
export const LIVE_PHASES: ReadonlySet<DemoPhase> = new Set<DemoPhase>(["warming_up", "fault_armed", "observing", "reporting"]);

export type HeldLive = { runId: string | null; seconds: LiveSecond[]; samples: LiveSample[]; totals: LiveSecond | null };

export const EMPTY_LIVE: HeldLive = { runId: null, seconds: [], samples: [], totals: null };

const byTime = (a: LiveSecond, b: LiveSecond) => a.t_s - b.t_s;

/**
 * Merges one feed into what the page holds: seconds by t_s (newer wins), samples and totals
 * replaced. A feed for another run starts over. totals.t_s -1 means no second has closed.
 */
export const applyFeed = (held: HeldLive, feed: LiveFeed): HeldLive => {
  const totals = feed.totals.t_s >= 0 ? feed.totals : null;
  if (feed.run_id !== held.runId) return { runId: feed.run_id, seconds: [...feed.seconds].sort(byTime), samples: feed.samples, totals };
  const merged = new Map(held.seconds.map((second) => [second.t_s, second]));
  for (const second of feed.seconds) merged.set(second.t_s, second);
  return { runId: held.runId, seconds: [...merged.values()].sort(byTime), samples: feed.samples, totals };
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
  const query = useDemoQuery({
    queryKey: demoQueryKeys.live(statusRunId),
    queryFn: async (): Promise<LiveFeed | null> => {
      const current = heldRef.current;
      const newest = current.seconds[current.seconds.length - 1];
      // after_s only for seconds of the run X1 reports, so a new run is read from its start.
      const afterS = newest !== undefined && current.runId === runRef.current ? newest.t_s : null;
      try {
        return await readDemoLive(api, afterS);
      } catch (error) {
        if (isNotRunning(error)) return null;
        throw error;
      }
    },
    enabled,
    refetchInterval: enabled ? liveMs : false,
  });

  const feed = query.data;
  useEffect(() => {
    if (feed) setHeld((current) => applyFeed(current, feed));
  }, [feed, query.dataUpdatedAt]);

  return held;
};
