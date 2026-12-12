import type { components } from "../../api/schema";

// Aliases of the generated contract types (root rule 4). Never copies.
export type LiveSecond = components["schemas"]["LiveSecond"];
export type LiveSample = components["schemas"]["LiveSample"];
export type Milestone = components["schemas"]["Milestone"];
export type MilestoneKind = Milestone["kind"];
export type DemoPhase = components["schemas"]["DemoStatus"]["phase"];
export type DemoEndReason = NonNullable<components["schemas"]["DemoStatus"]["end_reason"]>;
export type DemoRunOutcome = components["schemas"]["DemoReport"]["outcome"];
export type GhostRun = components["schemas"]["GhostRun"];
export type DemoArm = components["schemas"]["DemoReport"]["arm"];
export type DemoScenario = components["schemas"]["DemoReport"]["scenario"];
export type RecommendationState = components["schemas"]["Recommendation"]["state"];
/** Every state but pending has a chip (SCREENS 4.10.x item 2); pending shows the countdown instead. */
export type DecidedRecommendationState = Exclude<RecommendationState, "pending">;
