import type { DemoArm, DemoScenario, LiveSecond, Milestone, MilestoneKind } from "./types";

/** The measured window from injection, in seconds (D371, results pack). */
export const WINDOW_S = 83.041;

export type PlacedSecond = { t_inj_s: number; ok: number; failed: number };
export type PlacedMilestone = { kind: MilestoneKind; t_inj_s: number };

/** The recorded run's ID: "<scenario>-<arm>" (SCREENS 4.10 item 4). */
export const ghostId = (scenario: DemoScenario, arm: DemoArm): string => `${scenario}-${arm}`;

/** Parses an ISO time to epoch ms. An unparseable time is reported and treated as missing. */
const toMs = (milestone: Milestone): number | null => {
  const value = Date.parse(milestone.at);
  if (Number.isNaN(value)) {
    console.error(`[demo] milestone ${milestone.kind} has an unparseable time: ${milestone.at}`);
    return null;
  }
  return value;
};

/** The latest milestone of a kind, in epoch ms. A kind can arrive twice; the last one wins. */
const latestMs = (milestones: Milestone[], kind: MilestoneKind): number | null => {
  for (let i = milestones.length - 1; i >= 0; i -= 1) {
    const milestone = milestones[i];
    if (milestone?.kind === kind) return toMs(milestone);
  }
  return null;
};

/** Math.round, without -0 (so -0.5 shows as 0, not "-0"). */
const roundSecond = (value: number): number => Math.round(value) + 0;

/** (load_started.at - fault_injected.at) in seconds, or null while either is missing. */
export const tInjOffsetS = (milestones: Milestone[]): number | null => {
  const load = latestMs(milestones, "load_started");
  const injection = latestMs(milestones, "fault_injected");
  if (load === null || injection === null) return null;
  return (load - injection) / 1000;
};

/**
 * Live milestones in seconds from injection (at - fault_injected.at). Empty until the
 * injection is known: before it the chart's 0 means "now", so there is nothing to align to.
 */
export const placeLiveMilestones = (milestones: Milestone[]): PlacedMilestone[] => {
  const injection = latestMs(milestones, "fault_injected");
  if (injection === null) return [];
  return milestones.flatMap((milestone) => {
    const at = toMs(milestone);
    return at === null ? [] : [{ kind: milestone.kind, t_inj_s: (at - injection) / 1000 }];
  });
};

/** End of the measured window in seconds from injection: window_closed if held, else 83.041 s. */
const windowEndS = (milestones: Milestone[]): number => {
  const injection = latestMs(milestones, "fault_injected");
  const closed = latestMs(milestones, "window_closed");
  return injection !== null && closed !== null ? (closed - injection) / 1000 : WINDOW_S;
};

/**
 * Places live seconds on the chart's axis (SCREENS 4.10 item 4, DESIGN 10.8.1).
 * - Injection known: t_inj = round(t_s + offset). Seconds whose start (the unrounded
 *   t_s + offset) is at or after window_closed are dropped (D389): the load stops later and
 *   its cancellations would otherwise show as failures.
 * - Before that: t_inj = t_s - newest t_s, so the newest second sits at 0.
 * Duplicates by t_s merge (the later one wins). Output is sorted by t_inj_s.
 */
export const placeLiveSeconds = (seconds: LiveSecond[], milestones: Milestone[]): PlacedSecond[] => {
  const byT = new Map<number, LiveSecond>();
  for (const second of seconds) byT.set(second.t_s, second);
  if (byT.size === 0) return [];

  const offset = tInjOffsetS(milestones);
  const newest = Math.max(...byT.keys());
  const end = windowEndS(milestones);

  const placed: PlacedSecond[] = [];
  for (const second of byT.values()) {
    if (offset === null) {
      placed.push({ t_inj_s: second.t_s - newest, ok: second.transfers_ok, failed: second.transfers_failed });
      continue;
    }
    const start = second.t_s + offset;
    if (start >= end) continue; // D389 clip
    placed.push({ t_inj_s: roundSecond(start), ok: second.transfers_ok, failed: second.transfers_failed });
  }
  return placed.sort((a, b) => a.t_inj_s - b.t_inj_s);
};
