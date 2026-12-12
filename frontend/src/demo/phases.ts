import { compareInstants } from "../lib/instants";
import type { DemoPhase, DemoStatus, Milestone, MilestoneKind } from "./types";

/** SCREENS 4.10 item 3: the six steps in order, their labels and the line under each. */
export const STEPS: ReadonlyArray<{ phase: DemoPhase; label: string; line: string }> = [
  { phase: "preparing", label: "Preparing", line: "Checking the cluster, resetting the data, 60 s of quiet. About 2 min" },
  { phase: "warming_up", label: "Warming up", line: "Load running. Waiting for 6 control-plane checks. About 70 s" },
  { phase: "fault_armed", label: "Ready for fault", line: "Press Inject fault" },
  { phase: "observing", label: "Fault on", line: "Watching for 83 s from the moment the fault reached the primary" },
  { phase: "reporting", label: "Reporting", line: "Stopping the load and reading the results" },
  { phase: "resetting", label: "Resetting", line: "Restoring the cluster for the next run. About 2 min" },
];

/** The word the polite live region announces: "Phase: Fault on". */
export const phaseWord = (phase: DemoPhase): string => {
  if (phase === "idle") return "No run";
  if (phase === "blocked") return "Blocked";
  return STEPS.find((step) => step.phase === phase)?.label ?? phase;
};

/** SCREENS 4.10 item 3: the long labels of the milestone list. */
export const MILESTONE_LABEL: Record<MilestoneKind, string> = {
  load_started: "Load started",
  fault_ready: "Fault ready",
  fault_pressed: "Fault pressed",
  fault_injected: "Fault reached the primary",
  act: "Control plane acted",
  primary_frozen: "Faulted member frozen (in a proactive run it is usually a replica by then, because the switchover came first)",
  promotion: "New primary promoted",
  first_failed_write:
    "Recovery clock starts (first failed transfer). It is timed when that transfer finished, so a faster failure sent after it can show as a red bar up to about 2 s earlier",
  first_ack_after_promotion: "First transfer after promotion",
  window_closed: "Window closed",
  load_stopped: "Load stopped",
  recommended: "Control plane recommended a switchover",
};

/**
 * Every milestone X1 holds, a kind sent twice included, sorted by `at`, not by arrival: late
 * milestones read through exec slot in by their own time. Equal times keep X1's order (the sort
 * is stable). Position here is the number the chart's dots show (DESIGN 10.8.1 item 5).
 */
export const orderMilestones = (milestones: readonly Milestone[]): Milestone[] => [...milestones].sort((a, b) => compareInstants(a.at, b.at));

/** Seconds from injection: "+12.4 s", "-3.0 s", or blank while it is not known. */
export const formatTInj = (seconds: number | null): string => {
  if (seconds === null) return "";
  const sign = seconds < 0 ? "-" : "+";
  return `${sign}${Math.abs(seconds).toFixed(1)} s`;
};

/** Elapsed time as m:ss, for the current step ("1:42"). */
export const formatElapsed = (ms: number): string => {
  const total = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
};

/** Milliseconds since an ISO instant; 0 when the instant is unreadable or in the future. */
export const msSince = (iso: string, nowMs: number): number => {
  const at = new Date(iso).getTime();
  if (Number.isNaN(at)) {
    console.error("Demo console: not an ISO 8601 instant", iso);
    return 0;
  }
  return Math.max(0, nowMs - at);
};

const hasKind = (status: DemoStatus, kind: MilestoneKind) => status.milestones.some((milestone) => milestone.kind === kind);

/** Between the press and the injection (about 9 s on EKS, plan 11.4 fact 4). */
export const isApplyingFault = (status: DemoStatus | null): boolean =>
  status !== null &&
  (status.phase === "fault_armed" || status.phase === "observing") &&
  hasKind(status, "fault_pressed") &&
  !hasKind(status, "fault_injected");

/** The fault was pressed in the run that is still going. */
export const faultPressedThisRun = (status: DemoStatus): boolean =>
  ["fault_armed", "observing", "reporting", "resetting"].includes(status.phase) && hasKind(status, "fault_pressed");
