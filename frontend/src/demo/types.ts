import type { components } from "../api/schema";

/**
 * Aliases of the generated contract types for the demo console (contract v0.4.0).
 * Nothing here is written by hand: every shape comes from src/api/schema.d.ts (root rule 4).
 */
type Schemas = components["schemas"];

export type DemoStatus = Schemas["DemoStatus"];
export type DemoPhase = DemoStatus["phase"];
export type DemoArm = Schemas["DemoStartRequest"]["arm"];
export type DemoScenario = Schemas["DemoStartRequest"]["scenario"];
export type DemoStartRequest = Schemas["DemoStartRequest"];
export type DemoDecisionRequest = Schemas["DemoDecisionRequest"];
export type Recommendation = Schemas["Recommendation"];
export type RecommendationState = Recommendation["state"];
export type DemoEndReason = NonNullable<DemoStatus["end_reason"]>;
export type DemoReport = Schemas["DemoReport"];
export type DemoRunOutcome = DemoReport["outcome"];
export type Milestone = Schemas["Milestone"];
export type MilestoneKind = Milestone["kind"];
export type LiveFeed = Schemas["LiveFeed"];
export type LiveSecond = Schemas["LiveSecond"];
export type LiveSample = Schemas["LiveSample"];
export type GhostRun = Schemas["GhostRun"];
export type Figure = Schemas["Figure"];
