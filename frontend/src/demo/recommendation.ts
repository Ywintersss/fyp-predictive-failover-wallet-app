import { instantToNanos } from "../lib/instants";
import type { DecidedRecommendationState } from "../components/demo";
import type { DemoPhase, DemoReport, DemoStatus, Recommendation } from "./types";

/**
 * The recommend arm's card and report rows (SCREENS 4.10.x items 2 and 5, D608 to D610).
 * Critical (R2 ruling 8): every time difference is integer milliseconds from the ISO strings,
 * never float arithmetic on times. A time that cannot be read is logged, never shown as a number.
 */

const toMs = (iso: string): bigint => instantToNanos(iso) / 1_000_000n;

/** b - a in seconds with one decimal, rounded half up on whole milliseconds ("16.2"). */
export const tenthsBetween = (a: string, b: string): string => {
  const diff = toMs(b) - toMs(a);
  const abs = diff < 0n ? -diff : diff;
  const tenths = (abs + 50n) / 100n;
  return `${diff < 0n ? "-" : ""}${(tenths / 10n).toString()}.${(tenths % 10n).toString()}`;
};

/** X1's checked_at minus the browser time it arrived: add it to the browser clock to get server time. */
export const clockOffsetMs = (checkedAt: string, receivedAtMs: number): bigint => toMs(checkedAt) - BigInt(Math.trunc(receivedAtMs));

/** Whole seconds to the deadline on the server's clock, rounded up, never below 0. */
export const secondsLeft = (deadline: string, nowMs: number, offsetMs: bigint): bigint => {
  const left = toMs(deadline) - (BigInt(Math.trunc(nowMs)) + offsetMs);
  return left <= 0n ? 0n : (left + 999n) / 1000n;
};

/** Seconds between two instants, or null (logged) when either is missing or unreadable. */
const safeTenths = (a: string | null | undefined, b: string | null | undefined, what: string): string | null => {
  if (!a || !b) {
    console.error(`Recommendation: ${what} needs a time that is missing`);
    return null;
  }
  try {
    return tenthsBetween(a, b);
  } catch (error) {
    console.error(`Recommendation: ${what} has a time that is not ISO 8601`, error);
    return null;
  }
};

const injectionOf = (status: DemoStatus): string | null =>
  status.milestones.find((milestone) => milestone.kind === "fault_injected")?.at ?? status.report?.injected_at ?? null;

/** "{t} s after the fault", or "after the fault" when the injection is not known. */
const afterFault = (injection: string | null, raisedAt: string): string => {
  const t = safeTenths(injection, raisedAt, "the time after the fault");
  return t === null ? "after the fault" : `${t} s after the fault`;
};

const SWITCHOVER_LINE: Record<"ok" | "failed" | "running", string> = {
  running: "Switchover in progress.",
  ok: "Switchover done.",
  failed: "The switchover request failed. Patroni handles any failure itself.",
};

export type RecommendationView =
  | { kind: "waiting"; text: string }
  | { kind: "none"; text: string }
  | { kind: "pending"; title: string; text: string; secondsLeft: bigint; countdown: string }
  | { kind: "decided"; state: DecidedRecommendationState; lines: string[] };

/** Phases in which a recommendation may still come (ruling 7). */
const WAITING: ReadonlySet<DemoPhase> = new Set<DemoPhase>(["preparing", "warming_up", "fault_armed", "observing"]);

const decidedLines = (rec: Recommendation, injection: string | null): string[] => {
  const d = safeTenths(rec.offered_at, rec.decided_at, "the decision time");
  const after = d === null ? "after the recommendation" : `${d} s after the recommendation`;
  switch (rec.state) {
    case "approved":
      return [`Approved ${after}.`, SWITCHOVER_LINE[rec.switchover ?? "running"]];
    case "declined":
      return [`Declined ${after}. No switchover was made; Patroni handles any failure itself.`];
    case "expired":
      return ["Nobody decided within the window, so nothing was done. Patroni handles any failure itself."];
    case "too_late":
      return [`The score reached ${String(rec.theta)} ${afterFault(injection, rec.raised_at)}, too close to the freeze to ask for approval. No recommendation was offered.`];
    case "pending":
      return [];
  }
};

/**
 * What the recommendation card shows for X1's status, or null for no card. Shown only while the
 * held run's arm is recommend, kept at idle while X1 still names the arm (ruling 7).
 */
export const recommendationView = (status: DemoStatus | null, nowMs: number, offsetMs: bigint): RecommendationView | null => {
  if (status?.arm !== "recommend") return null;
  const rec = status.recommendation ?? null;
  const injection = injectionOf(status);
  // The recommend arm always runs at 0.25 (D608); X1 sends it as theta.
  const theta = String(status.theta ?? 0.25);

  if (rec === null) {
    if (status.milestones.some((milestone) => milestone.kind === "window_closed")) {
      return { kind: "none", text: `The score stayed below ${theta}, so no switchover was recommended.` };
    }
    return WAITING.has(status.phase) ? { kind: "waiting", text: "Waiting for the control plane's recommendation." } : null;
  }

  if (rec.state === "pending") {
    let left = 0n;
    if (rec.deadline === null) console.error("Recommendation: pending without a deadline");
    else {
      try {
        left = secondsLeft(rec.deadline, nowMs, offsetMs);
      } catch (error) {
        console.error("Recommendation: deadline is not ISO 8601", error);
      }
    }
    return {
      kind: "pending",
      title: "Switchover recommended",
      text: `The health score reached ${rec.score.toFixed(3)} (threshold ${String(rec.theta)}) ${afterFault(injection, rec.raised_at)}.`,
      secondsLeft: left,
      countdown: `${left.toString()} s left to decide`,
    };
  }
  return { kind: "decided", state: rec.state, lines: decidedLines(rec, injection) };
};

/** The report card's two rows for a recommend run (SCREENS 4.10.x item 5). */
export const recommendationReportCells = (report: DemoReport): { recommendation: string; raised: string | null } => {
  const rec = report.recommendation ?? null;
  if (rec === null) return { recommendation: "None (the score stayed below 0.25)", raised: null };
  const t = safeTenths(report.injected_at, rec.raised_at, "the report's raised time");
  const d = safeTenths(rec.offered_at, rec.decided_at, "the report's decision time");
  const after = d === null ? "" : ` after ${d} s`;
  const raised = t === null ? "After the fault" : `${t} s after the fault`;
  switch (rec.state) {
    case "approved":
      if (rec.switchover === null) console.error("Recommendation: a report with an approved switchover still running");
      return { recommendation: `Approved${after}${rec.switchover === "ok" ? "; switchover done" : rec.switchover === "failed" ? "; switchover failed" : ""}`, raised };
    case "declined":
      return { recommendation: `Declined${after}`, raised };
    case "expired":
      return { recommendation: "No decision within the window", raised };
    case "too_late":
      return { recommendation: t === null ? "Offered too late" : `Offered too late (${t} s after the fault)`, raised };
    case "pending":
      console.error("Recommendation: a report with a recommendation still pending");
      return { recommendation: "No decision within the window", raised };
  }
};
