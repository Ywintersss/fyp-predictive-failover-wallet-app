import { instantToNanos } from "../lib/instants";
import type { DemoArm, DemoReport, DemoScenario, Figure, GhostRun, MilestoneKind } from "./types";

export type ReportRowKey = "failed_transfers" | "time_to_recovery" | "first_failed" | "first_ack" | "promoted_member";

/** SCREENS 4.10 item 6: the report's rows, in order. */
export const REPORT_ROWS: ReadonlyArray<{ key: ReportRowKey; label: string }> = [
  { key: "failed_transfers", label: "Failed transfers in the window" },
  { key: "time_to_recovery", label: "Time to recovery" },
  { key: "first_failed", label: "First failed transfer (seconds from injection)" },
  { key: "first_ack", label: "First transfer after promotion (seconds from injection)" },
  { key: "promoted_member", label: "Promoted member" },
];

/**
 * C1's figure labels in the four files under public/ghosts/, mapped to report rows, matched by
 * the label exactly as C1 wrote it (ruling C). Critical: a label not listed here is never
 * dropped; its pack figure goes to the "Results pack" list under the table. A figure is mapped
 * only when it alone stands for the row: the single-run failed-transfer figures of several runs
 * ("lowest of 5", "value 1 of 3") stay in the list. Relabelled files need this table updated;
 * a test fails if a label here is missing from every file.
 */
export const FIGURE_ROW: Readonly<Record<string, ReportRowKey>> = {
  // Results-pack figures (pack_figures).
  "MTTR, mean of 5 runs (19.228 to 20.234 s)": "time_to_recovery",
  "MTTR, mean of 3 runs (2.102 to 3.094 s)": "time_to_recovery",
  "Failed transfers in each of 5 runs": "failed_transfers",
  "Failed transfers, run 90b8": "failed_transfers",
  // The recorded run's own values (run_figures).
  "MTTR, run 038d": "time_to_recovery",
  "MTTR, run a87c": "time_to_recovery",
  "MTTR, run 90b8": "time_to_recovery",
  "Failed transfers in the 83.041 s window, run 038d": "failed_transfers",
  "Failed transfers in the 83.041 s window, run a87c": "failed_transfers",
  "Failed transfers in the 83.041 s window, run ee8a": "failed_transfers",
  "Failed transfers in the 83.041 s window, run 90b8": "failed_transfers",
};

export const SCENARIO_LABEL: Record<DemoScenario, string> = { "slow-then-crash": "Slow then crash", "slow-recovers": "Slow, then recovers" };
export const ARM_LABEL: Record<DemoArm, string> = { reactive: "Reactive", proactive: "Proactive", recommend: "Recommend" };
export const otherArm = (arm: DemoArm): DemoArm => (arm === "reactive" ? "proactive" : "reactive");

/**
 * The arm whose recorded run stands for this arm's evaluation. Critical (D610): recommend has no
 * recorded run of its own; declining is the reactive path, so it is compared with reactive.
 */
export const recordedArm = (arm: DemoArm): DemoArm => (arm === "recommend" ? "reactive" : arm);

/** SCREENS 4.10.x item 4: the caption that replaces "Compare with" on a recommend run. */
export const RECOMMEND_RECORDED_CAPTION = "Recorded run: reactive arm (no approval)";

/** b - a in seconds with exactly 3 decimals, from the ISO strings (no float time arithmetic). */
export const secondsBetween = (a: string, b: string): string => {
  const ms = (instantToNanos(b) - instantToNanos(a)) / 1_000_000n;
  const sign = ms < 0n ? "-" : "";
  const abs = ms < 0n ? -ms : ms;
  return `${sign}${(abs / 1000n).toString()}.${(abs % 1000n).toString().padStart(3, "0")} s`;
};

/** Times from injection; an unreadable time is reported, never shown as a number. */
const fromInjection = (report: DemoReport, at: string | null): string => {
  if (at === null) return "None";
  try {
    return secondsBetween(report.injected_at, at);
  } catch (error) {
    console.error("Demo report: a time is not ISO 8601", error);
    return "Unreadable";
  }
};

/** The live column (D389): null MTTR is "No MTTR"; a null first failure is "None". */
export const liveCells = (report: DemoReport): Record<ReportRowKey, string> => ({
  failed_transfers: String(report.failed_transfers),
  time_to_recovery:
    report.mttr_estimate_s === null ? (report.outcome === "no_failover" ? "No MTTR, no failover" : "No MTTR") : `${report.mttr_estimate_s.toFixed(3)} s`,
  first_failed: fromInjection(report, report.first_failed_at),
  first_ack: fromInjection(report, report.first_ack_after_promotion_at),
  promoted_member: report.promoted_member ?? "None",
});

const STAT_WORD: Record<Figure["stat"], string> = { mean: "mean", median: "median", single_run: "single run", count: "count", rate: "rate" };

/** run_figures are unrounded (plan 11.5 fact 3): format here. Every figure names its statistic and n (D373). */
export const formatValue = (value: number, unit: string): string => {
  const shown = Number.isInteger(value) ? String(value) : value.toFixed(3);
  return unit === "" ? shown : `${shown} ${unit}`;
};

export const formatFigure = (figure: Figure): string => `${formatValue(figure.value, figure.unit)}, ${STAT_WORD[figure.stat]}, n ${figure.n}`;

/** The short run name shown in the report, the last part of the run ID ("038d"). */
export const shortRunId = (runId: string): string => runId.split("-").pop() ?? runId;

const rowOf = (figure: Figure): ReportRowKey | undefined => FIGURE_ROW[figure.label];

/** The results-pack figure for a row, with its statistic and n; null when none matches. */
export const packValue = (ghost: GhostRun, row: ReportRowKey): string | null => {
  const figure = ghost.pack_figures.find((candidate) => rowOf(candidate) === row);
  return figure ? formatFigure(figure) : null;
};

const MILESTONE_ROW: Partial<Record<ReportRowKey, MilestoneKind>> = { first_failed: "first_failed_write", first_ack: "first_ack_after_promotion" };

/** The recorded run's own value: its run_figures by label, else its milestones for the two time rows. */
export const recordedValue = (ghost: GhostRun, row: ReportRowKey): string | null => {
  const prefix = `Recorded run ${shortRunId(ghost.source_run_id)}: `;
  const figure = ghost.run_figures.find((candidate) => rowOf(candidate) === row);
  if (figure) return prefix + formatValue(figure.value, figure.unit);
  const kind = MILESTONE_ROW[row];
  const milestone = kind ? ghost.milestones.find((candidate) => candidate.kind === kind) : undefined;
  return milestone ? `${prefix}${milestone.t_inj_s.toFixed(3)} s` : null;
};

/** Pack figures that match no row: listed under the table so no figure is dropped. */
export const unmatchedFigures = (ghosts: ReadonlyArray<GhostRun | null>): Array<{ arm: DemoArm; figure: Figure }> =>
  ghosts.flatMap((ghost) => (ghost === null ? [] : ghost.pack_figures.filter((figure) => rowOf(figure) === undefined).map((figure) => ({ arm: ghost.arm, figure }))));
