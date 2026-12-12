import {
  Activity,
  ArrowLeftRight,
  Ban,
  Check,
  Circle,
  CircleCheck,
  CircleX,
  ClipboardCheck,
  Clock,
  FileText,
  Minus,
  OctagonX,
  RotateCcw,
  ShieldAlert,
  TriangleAlert,
  Unplug,
  X,
  Zap,
} from "lucide-react";
import { DemoBadge, type DemoBadgeSpec } from "./DemoBadge";
import type { DecidedRecommendationState, DemoEndReason, DemoPhase, DemoRunOutcome, LiveSample } from "./types";

// Colour pairs from DESIGN 10.8, through semantic token utilities only.
const MUTED = "bg-muted text-fg";
const INFO = "bg-info-bg text-info-fg";
const WARNING = "bg-warning-bg text-warning-fg";
const DANGER = "bg-danger-bg text-danger-fg";
const SUCCESS = "bg-success-bg text-success-fg";
const ACCENT = "bg-accent-subtle text-accent-text";

const PHASE: Record<DemoPhase, DemoBadgeSpec> = {
  idle: { label: "No run", icon: Circle, classes: MUTED },
  preparing: { label: "Preparing", icon: ClipboardCheck, classes: INFO },
  warming_up: { label: "Warming up", icon: Activity, classes: INFO },
  fault_armed: { label: "Ready for fault", icon: Zap, classes: ACCENT },
  observing: { label: "Fault on", icon: TriangleAlert, classes: WARNING },
  reporting: { label: "Reporting", icon: FileText, classes: INFO },
  resetting: { label: "Resetting", icon: RotateCcw, classes: INFO },
  blocked: { label: "Blocked", icon: OctagonX, classes: DANGER },
};

// Colour does not say whether the outcome was right (DESIGN 10.8).
const RUN_OUTCOME: Record<DemoRunOutcome, DemoBadgeSpec> = {
  failover: { label: "Failover", icon: ArrowLeftRight, classes: INFO },
  false_failover: { label: "False failover", icon: TriangleAlert, classes: WARNING },
  no_failover: { label: "No failover", icon: Minus, classes: MUTED },
};

const END_REASON: Record<DemoEndReason, DemoBadgeSpec> = {
  completed: { label: "Completed", icon: CircleCheck, classes: SUCCESS },
  aborted: { label: "Aborted", icon: Ban, classes: WARNING },
  gate_failed: { label: "Gate failed", icon: ShieldAlert, classes: WARNING },
  error: { label: "Error", icon: CircleX, classes: DANGER },
};

// No response means unknown, so timeouts and connection errors are warning, not danger.
const REQUEST_OUTCOME: Record<LiveSample["outcome"], DemoBadgeSpec> = {
  ack: { label: "Acknowledged", icon: CircleCheck, classes: SUCCESS },
  rejected: { label: "Rejected", icon: Ban, classes: MUTED },
  timeout: { label: "Timed out", icon: Clock, classes: WARNING },
  conn_error: { label: "No connection", icon: Unplug, classes: WARNING },
  server_error: { label: "Server error", icon: CircleX, classes: DANGER },
};

/** The phase chip's word, for text that names the phase (the chart's aria-label). */
export const phaseWord = (phase: DemoPhase): string => PHASE[phase].label;

// SCREENS 4.10.x item 2. Critical (R2 ruling 9): the colour never judges the decision. Approving
// is right on slow-then-crash and wrong on slow-recovers, so Approved and Declined share INFO,
// and none of the four uses SUCCESS.
const RECOMMENDATION: Record<DecidedRecommendationState, DemoBadgeSpec> = {
  approved: { label: "Approved", icon: Check, classes: INFO },
  declined: { label: "Declined", icon: X, classes: INFO },
  expired: { label: "No decision", icon: Clock, classes: MUTED },
  too_late: { label: "Too late", icon: TriangleAlert, classes: WARNING },
};

export const PhaseChip =({ phase }: { phase: DemoPhase }) => <DemoBadge spec={PHASE[phase]} />;
export const RunOutcomeChip = ({ outcome }: { outcome: DemoRunOutcome }) => <DemoBadge spec={RUN_OUTCOME[outcome]} />;
export const EndReasonChip = ({ reason }: { reason: DemoEndReason }) => <DemoBadge spec={END_REASON[reason]} />;
export const RequestOutcomeChip = ({ outcome }: { outcome: LiveSample["outcome"] }) => (
  <DemoBadge spec={REQUEST_OUTCOME[outcome]} />
);

export const RecommendationChip = ({ state }: { state: DecidedRecommendationState }) => <DemoBadge spec={RECOMMENDATION[state]} />;
