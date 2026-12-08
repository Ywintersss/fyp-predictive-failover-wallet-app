import { readStorage, writeStorage } from "../lib/storage";

/** SCREENS.md 2.3, in the same order. */
export const SCENARIOS = ["normal", "slow", "timeout", "db-unavailable", "upstream-unavailable", "network-error", "replica-lag", "run-active", "demo-active"] as const;
export type Scenario = (typeof SCENARIOS)[number];

export const SCENARIO_STORAGE_KEY = "vl-mock-scenario";

export const SCENARIO_DESCRIPTIONS: Record<Scenario, string> = {
  normal: "Correct responses.",
  slow: "Every request waits 4 seconds, still under the timeout.",
  timeout: "Requests never answer, so the 5 second timeout fires.",
  "db-unavailable": "Writes and primary reads (A2, T3) return 503 DB_UNAVAILABLE.",
  "upstream-unavailable": "Transfers return 503 UPSTREAM_UNAVAILABLE.",
  "network-error": "Requests fail with a network error.",
  "replica-lag": "Reads return data from before the latest write.",
  "run-active": "The Load Generator reports a run in progress.",
  "demo-active": "The Load Generator reports a demo run in progress.",
};

export const isScenario = (value: unknown): value is Scenario => typeof value === "string" && (SCENARIOS as readonly string[]).includes(value);

/** The saved scenario, read on every mock request so a switch applies without a reload. */
export const readScenario = (): Scenario => {
  const saved = readStorage("session", SCENARIO_STORAGE_KEY);
  if (saved === null) return "normal";
  if (isScenario(saved)) return saved;
  console.warn(`Unknown mock scenario "${saved}", using normal`);
  return "normal";
};

export const saveScenario = (scenario: Scenario): void => {
  writeStorage("session", SCENARIO_STORAGE_KEY, scenario);
};
