import { faultPressedThisRun } from "./phases";
import type { DemoConnection } from "./polls";
import type { DemoArm, DemoPhase, DemoScenario, DemoStatus } from "./types";

export const REASON = {
  noKey: "Enter the demo key to use the controls.",
  runInProgress: "A run is in progress.",
  blocked: "The cluster is blocked. See the alert below.",
  evaluation: "An evaluation run is in progress.",
  opensAfterWarmUp: "Inject fault opens after warm-up.",
  injected: "The fault has been injected.",
  nothingToAbort: "Nothing to abort.",
  resetting: "The cluster is resetting.",
  // Not in SCREENS 4.10's table; the states table names these two conditions (CC-166).
  lostContact: "Lost contact with the control API.",
  connecting: "Connecting to the control API.",
} as const;

/** This browser's scenario and arm for the next Start. */
export type RunChoice = { scenario: DemoScenario; arm: DemoArm };

export const DEFAULT_CHOICE: RunChoice = { scenario: "slow-then-crash", arm: "proactive" };

/**
 * The scenario and arm the page shows. From Start until idle that is X1's run, not this
 * browser's choice, so every viewer sees the same run (SCREENS 4.10 item 2); the live chart
 * picks its recorded run from the same pair.
 */
export const shownChoice = (status: DemoStatus | null, connection: DemoConnection, choice: RunChoice): RunChoice => {
  const idle = status?.phase === "idle" && connection === "ok";
  return { scenario: !idle && status?.scenario ? status.scenario : choice.scenario, arm: !idle && status?.arm ? status.arm : choice.arm };
};

export type ButtonState = { enabled: boolean; reason: string | null };
export type ControlStates = { start: ButtonState; inject: ButtonState; abort: ButtonState };
/** frozenReason: the read freeze stops X3 to X6 (SCREENS 1.6 item 1); "An evaluation run is in progress." during one. */
export type ControlInput = { status: DemoStatus | null; connection: DemoConnection; keyAccepted: boolean; frozenReason: string | null };

const ABORTABLE: ReadonlySet<DemoPhase> = new Set<DemoPhase>(["preparing", "warming_up", "fault_armed", "observing", "reporting"]);
const on: ButtonState = { enabled: true, reason: null };
const off = (reason: string): ButtonState => ({ enabled: false, reason });

/** Without contact the last state is not current: Start and Inject fault wait for it (SCREENS 4.10 states). */
const contactReason = (connection: DemoConnection): string | null =>
  connection === "lost" ? REASON.lostContact : connection === "connecting" ? REASON.connecting : null;

/**
 * SCREENS 4.10's enable table with its reason lines. Critical: a failed poll never counts as
 * idle (DESIGN 13 item 10), so lost contact keeps Start and Inject fault disabled, while Abort
 * stays as the last known phase allowed.
 */
export const controlState = ({ status, connection, keyAccepted, frozenReason }: ControlInput): ControlStates => {
  const contact = contactReason(connection);
  const phase = status?.phase ?? null;

  const start = ((): ButtonState => {
    if (!keyAccepted) return off(REASON.noKey);
    if (frozenReason !== null) return off(frozenReason);
    if (contact !== null || phase === null) return off(contact ?? REASON.connecting);
    if (phase === "blocked") return off(REASON.blocked);
    if (phase !== "idle") return off(REASON.runInProgress);
    return on;
  })();

  const inject = ((): ButtonState => {
    if (!keyAccepted) return off(REASON.noKey);
    if (frozenReason !== null) return off(frozenReason);
    if (contact !== null || status === null) return off(contact ?? REASON.connecting);
    if (status.fault_enabled) return on;
    return off(faultPressedThisRun(status) ? REASON.injected : REASON.opensAfterWarmUp);
  })();

  const abort = ((): ButtonState => {
    if (!keyAccepted) return off(REASON.noKey);
    if (frozenReason !== null) return off(frozenReason);
    if (phase === null) return off(REASON.connecting);
    if (ABORTABLE.has(phase)) return on;
    return off(phase === "resetting" ? REASON.resetting : REASON.nothingToAbort);
  })();

  return { start, inject, abort };
};

const clockFormat = new Intl.DateTimeFormat("en-MY", { timeStyle: "medium" });

/** The line under Inject fault while the phase is fault_armed, from fault_deadline (SCREENS 4.10). */
export const countdownLine = (status: DemoStatus | null, nowMs: number): string | null => {
  if (status?.phase !== "fault_armed" || !status.fault_enabled || status.fault_deadline === null) return null;
  const deadline = new Date(status.fault_deadline);
  if (Number.isNaN(deadline.getTime())) {
    console.error("Demo console: fault_deadline is not an ISO 8601 instant", status.fault_deadline);
    return null;
  }
  const left = Math.max(0, Math.ceil((deadline.getTime() - nowMs) / 1000));
  return `Inject the fault by ${clockFormat.format(deadline)} or the run stops by itself (${left} s left)`;
};
