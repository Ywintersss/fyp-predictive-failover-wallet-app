import { describe, expect, test, vi } from "vitest";
import { clockOffsetMs, recommendationReportCells, recommendationView, secondsLeft, tenthsBetween } from "./recommendation";
import { demoStatusFixture, milestoneFixture, reportFixture } from "./testFixtures";
import type { DemoStatus, Recommendation } from "./types";

const INJECTED = "2026-12-08T10:02:00.000Z";
const RAISED = "2026-12-08T10:02:16.240Z"; // 16.24 s after the fault
const OFFERED = "2026-12-08T10:02:17.000Z";
const DEADLINE = "2026-12-08T10:02:32.000Z";
const ms = (iso: string) => new Date(iso).getTime();

const rec = (overrides: Partial<Recommendation> = {}): Recommendation => ({
  raised_at: RAISED,
  offered_at: OFFERED,
  score: 0.2731,
  theta: 0.25,
  deadline: DEADLINE,
  state: "pending",
  decided_at: null,
  switchover: null,
  ...overrides,
});

const held = (overrides: Partial<DemoStatus> = {}): DemoStatus =>
  demoStatusFixture({
    run_id: "r-20261208T100000Z-ab12",
    phase: "observing",
    arm: "recommend",
    scenario: "slow-then-crash",
    theta: 0.25,
    milestones: [milestoneFixture("fault_injected", INJECTED, 0)],
    ...overrides,
  });

describe("time arithmetic in integer milliseconds (R2 ruling 8)", () => {
  test("tenthsBetween rounds to one decimal", () => {
    expect(tenthsBetween(INJECTED, RAISED)).toBe("16.2");
    expect(tenthsBetween(INJECTED, "2026-12-08T10:02:16.250Z")).toBe("16.3");
    expect(tenthsBetween(OFFERED, "2026-12-08T10:02:21.000123Z")).toBe("4.0");
    expect(tenthsBetween(RAISED, INJECTED)).toBe("-16.2");
  });

  test("clockOffsetMs is X1's checked_at minus the browser time it arrived", () => {
    expect(clockOffsetMs("2026-12-08T10:00:01.000Z", ms("2026-12-08T10:00:03.500Z"))).toBe(-2500n);
  });

  test("secondsLeft: whole seconds, corrected by the offset, never below 0", () => {
    expect(secondsLeft(DEADLINE, ms("2026-12-08T10:02:20.000Z"), 0n)).toBe(12n);
    expect(secondsLeft(DEADLINE, ms("2026-12-08T10:02:20.400Z"), 0n)).toBe(12n); // 11.6 s rounds up
    // The browser runs 3 s behind the server: 3 s less is left than its own clock says.
    expect(secondsLeft(DEADLINE, ms("2026-12-08T10:02:20.000Z"), 3000n)).toBe(9n);
    expect(secondsLeft(DEADLINE, ms("2026-12-08T10:02:40.000Z"), 0n)).toBe(0n);
  });
});

describe("recommendationView (SCREENS 4.10.x item 2)", () => {
  const now = ms("2026-12-08T10:02:20.000Z");

  test("only for a held recommend run", () => {
    expect(recommendationView(null, now, 0n)).toBeNull();
    expect(recommendationView(held({ arm: "proactive" }), now, 0n)).toBeNull();
    expect(recommendationView(demoStatusFixture(), now, 0n)).toBeNull();
  });

  test.each(["preparing", "warming_up", "fault_armed", "observing"] as const)("%s without a recommendation is waiting (ruling 7)", (phase) => {
    expect(recommendationView(held({ phase, milestones: [] }), now, 0n)).toEqual({ kind: "waiting", text: "Waiting for the control plane's recommendation." });
  });

  test("window closed and no recommendation", () => {
    const status = held({ phase: "reporting", milestones: [milestoneFixture("fault_injected", INJECTED, 0), milestoneFixture("window_closed", "2026-12-08T10:03:23.041Z", 83.041)] });
    expect(recommendationView(status, now, 0n)).toEqual({ kind: "none", text: "The score stayed below 0.25, so no switchover was recommended." });
  });

  test("an aborted run past observing without a recommendation shows no card", () => {
    expect(recommendationView(held({ phase: "resetting" }), now, 0n)).toBeNull();
  });

  test("pending: body with score, threshold and time after the fault; countdown", () => {
    expect(recommendationView(held({ recommendation: rec() }), now, 0n)).toEqual({
      kind: "pending",
      title: "Switchover recommended",
      text: "The health score reached 0.273 (threshold 0.25) 16.2 s after the fault.",
      secondsLeft: 12n,
      countdown: "12 s left to decide",
    });
  });

  test.each([
    [null, "Switchover in progress."],
    ["ok", "Switchover done."],
    ["failed", "The switchover request failed. Patroni handles any failure itself."],
  ] as const)("approved with switchover %s", (switchover, line) => {
    const status = held({ recommendation: rec({ state: "approved", decided_at: "2026-12-08T10:02:21.360Z", switchover }) });
    expect(recommendationView(status, now, 0n)).toEqual({ kind: "decided", state: "approved", lines: ["Approved 4.4 s after the recommendation.", line] });
  });

  test("declined", () => {
    const status = held({ recommendation: rec({ state: "declined", decided_at: "2026-12-08T10:02:19.000Z" }) });
    expect(recommendationView(status, now, 0n)).toEqual({
      kind: "decided",
      state: "declined",
      lines: ["Declined 2.0 s after the recommendation. No switchover was made; Patroni handles any failure itself."],
    });
  });

  test("expired", () => {
    expect(recommendationView(held({ recommendation: rec({ state: "expired" }) }), now, 0n)).toEqual({
      kind: "decided",
      state: "expired",
      lines: ["Nobody decided within the window, so nothing was done. Patroni handles any failure itself."],
    });
  });

  test("too_late", () => {
    const late = rec({ state: "too_late", raised_at: "2026-12-08T10:02:36.000Z", offered_at: null, deadline: null });
    expect(recommendationView(held({ recommendation: late }), now, 0n)).toEqual({
      kind: "decided",
      state: "too_late",
      lines: ["The score reached 0.25 36.0 s after the fault, too close to the freeze to ask for approval. No recommendation was offered."],
    });
  });

  test("kept at idle after the run while X1 still names the arm (ruling 7)", () => {
    const status = held({ phase: "idle", recommendation: rec({ state: "expired" }) });
    expect(recommendationView(status, now, 0n)).toMatchObject({ kind: "decided", state: "expired" });
  });

  test("a pending recommendation without a deadline is reported and shows 0 s", () => {
    const errors = vi.spyOn(console, "error").mockImplementation(() => undefined);
    expect(recommendationView(held({ recommendation: rec({ deadline: null }) }), now, 0n)).toMatchObject({ kind: "pending", secondsLeft: 0n });
    expect(errors).toHaveBeenCalled();
    errors.mockRestore();
  });
});

describe("recommendationReportCells (SCREENS 4.10.x item 5)", () => {
  const report = (recommendation: Recommendation | null) => reportFixture({ arm: "recommend", injected_at: INJECTED, recommendation });

  test.each([
    [rec({ state: "approved", decided_at: "2026-12-08T10:02:21.360Z", switchover: "ok" }), "Approved after 4.4 s; switchover done"],
    [rec({ state: "approved", decided_at: "2026-12-08T10:02:21.360Z", switchover: "failed" }), "Approved after 4.4 s; switchover failed"],
    [rec({ state: "declined", decided_at: "2026-12-08T10:02:19.000Z" }), "Declined after 2.0 s"],
    [rec({ state: "expired" }), "No decision within the window"],
    [rec({ state: "too_late", raised_at: "2026-12-08T10:02:36.000Z", offered_at: null, deadline: null }), "Offered too late (36.0 s after the fault)"],
  ])("%#: %s", (recommendation, text) => {
    const cells = recommendationReportCells(report(recommendation));
    expect(cells.recommendation).toBe(text);
    expect(cells.raised).toBe(`${tenthsBetween(INJECTED, recommendation.raised_at)} s after the fault`);
  });

  test("no recommendation: None, and no Raised row", () => {
    expect(recommendationReportCells(report(null))).toEqual({ recommendation: "None (the score stayed below 0.25)", raised: null });
    expect(recommendationReportCells(reportFixture({ arm: "recommend", injected_at: INJECTED }))).toEqual({ recommendation: "None (the score stayed below 0.25)", raised: null });
  });
});
