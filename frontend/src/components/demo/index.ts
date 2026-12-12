// The demo console's chart components (package B3). B2 imports only from here; the props are
// fixed by B3's brief.
export type {
  DemoArm,
  DemoEndReason,
  DemoPhase,
  DemoRunOutcome,
  DemoScenario,
  GhostRun,
  LiveSample,
  LiveSecond,
  Milestone,
  MilestoneKind,
  DecidedRecommendationState,
  RecommendationState,
} from "./types";
export { LiveChart, type LiveChartProps } from "./LiveChart";
export { RecentRequestsTable, type RecentRequestsTableProps } from "./RecentRequestsTable";
export { EndReasonChip, PhaseChip, RecommendationChip, RequestOutcomeChip, RunOutcomeChip } from "./chips";
export { ghostId, placeLiveSeconds, tInjOffsetS } from "./placement";
export { MILESTONE_SHORT_LABEL } from "./milestoneLabels";
