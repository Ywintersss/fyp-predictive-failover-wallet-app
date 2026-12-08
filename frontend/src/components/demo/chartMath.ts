import type { PlacedSecond } from "./placement";
import type { GhostRun } from "./types";

type GhostSecond = GhostRun["seconds"][number];

/** The axis range in seconds from injection (DESIGN 10.8.1 item 1). */
export const X_MIN = -60;
export const X_MAX = 90;
/** Maximum label rows above the plot before a numbered dot stands in (DESIGN 10.8.1 item 5). */
export const LABEL_ROWS = 3;

/** y runs from 0 to the larger of 40 and the data's maximum rounded up to 10. */
export const yMax = (values: number[]): number => {
  const top = values.reduce((max, value) => Math.max(max, value), 0);
  return Math.max(40, Math.ceil(top / 10) * 10);
};

/** Tick positions: every 15 s, every 30 s under 640px. */
export const xTicks = (narrow: boolean): number[] => {
  const step = narrow ? 30 : 15;
  const ticks: number[] = [];
  for (let t = X_MIN; t <= X_MAX; t += step) ticks.push(t);
  return ticks;
};

export type Counts = { ok: number; failed: number };
export type LastTen = { live: Counts; recorded: Counts | null };

/**
 * The "Last 10 s" sentence's numbers: the live run's last 10 placed seconds, and the recorded
 * run over the same t_inj range. Null when no live second is placed.
 */
export const lastTenSummary = (live: PlacedSecond[], ghost: GhostSecond[] | null): LastTen | null => {
  const last = live.slice(-10);
  const first = last[0];
  const final = last[last.length - 1];
  if (first === undefined || final === undefined) return null;
  const liveCounts = last.reduce<Counts>((sum, s) => ({ ok: sum.ok + s.ok, failed: sum.failed + s.failed }), { ok: 0, failed: 0 });
  if (ghost === null) return { live: liveCounts, recorded: null };
  const recorded = ghost
    .filter((s) => s.t_inj_s >= first.t_inj_s && s.t_inj_s <= final.t_inj_s)
    .reduce<Counts>((sum, s) => ({ ok: sum.ok + s.transfers_ok, failed: sum.failed + s.transfers_failed }), { ok: 0, failed: 0 });
  return { live: liveCounts, recorded };
};

/**
 * Assigns each label (in drawing order, sorted by x) the first row where it does not overlap
 * the previous label in that row. Null means no row is free: draw a numbered dot instead.
 */
export const stackLabels = (labels: { x: number; width: number }[]): (number | null)[] => {
  const rowEnds: number[] = Array.from({ length: LABEL_ROWS }, () => Number.NEGATIVE_INFINITY);
  return labels.map(({ x, width }) => {
    const row = rowEnds.findIndex((end) => x >= end);
    if (row === -1) return null;
    rowEnds[row] = x + width + 4; // 4px gap between labels in a row
    return row;
  });
};
