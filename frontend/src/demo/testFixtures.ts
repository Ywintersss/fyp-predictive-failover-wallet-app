import type { DemoReport, DemoStatus, LiveFeed, LiveSecond, Milestone } from "./types";

/** Test data for the demo console. Imported only by tests. */

export const demoStatusFixture = (overrides: Partial<DemoStatus> = {}): DemoStatus => ({
  run_id: null,
  phase: "idle",
  phase_since: "2026-12-08T10:00:00.000Z",
  arm: null,
  scenario: null,
  theta: null,
  fault_enabled: false,
  fault_deadline: null,
  milestones: [],
  end_reason: null,
  message: null,
  report: null,
  checked_at: "2026-12-08T10:00:01.000Z",
  ...overrides,
});

export const milestoneFixture = (kind: Milestone["kind"], at: string, tInjS: number | null = null): Milestone => ({ kind, at, t_inj_s: tInjS });

export const liveSecondFixture = (tS: number, ok = 30, failed = 0): LiveSecond => ({
  t_s: tS,
  transfers_ok: ok,
  transfers_failed: failed,
  reads_ok: 10,
  reads_failed: 0,
});

export const liveFeedFixture = (runId: string, seconds: LiveSecond[], overrides: Partial<LiveFeed> = {}): LiveFeed => ({
  run_id: runId,
  mode: "demo",
  seconds,
  samples: [],
  totals: seconds.length > 0 ? (seconds[seconds.length - 1] as LiveSecond) : { ...liveSecondFixture(-1, 0, 0), reads_ok: 0 },
  checked_at: "2026-12-08T10:01:00.000Z",
  ...overrides,
});

export const reportFixture = (overrides: Partial<DemoReport> = {}): DemoReport => ({
  run_id: "r-20261208T100000Z-ab12",
  arm: "proactive",
  scenario: "slow-then-crash",
  theta: 0.25,
  outcome: "failover",
  injected_at: "2026-12-08T10:02:00.000Z",
  window_s: 83.041,
  failed_transfers: 12,
  first_failed_at: "2026-12-08T10:02:44.500Z",
  first_ack_after_promotion_at: "2026-12-08T10:02:58.250Z",
  mttr_estimate_s: 13.75,
  promoted_member: "patroni-1",
  basis: "live_estimate",
  ...overrides,
});
