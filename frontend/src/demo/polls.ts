import type { DemoPhase, LiveFeed, LiveSample, LiveSecond } from "./types";

/**
 * Pure state for the X1 and X2 polls. The polls themselves, and every X1 or X2 request, live in
 * useDemoQuery.ts; this file sends nothing.
 */

export const demoQueryKeys = {
  status: () => ["demo", "status"] as const,
  live: (runId: string | null) => ["demo", "live", runId] as const,
};

/** connecting: X1 has not answered since entry. lost: the newest X1 failed (the last state stays). */
export type DemoConnection = "connecting" | "ok" | "lost";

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
