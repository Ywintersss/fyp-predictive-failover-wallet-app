import { describe, expect, test } from "vitest";
import { controlState, countdownLine, REASON, type ControlInput } from "./controls";
import { formatElapsed, formatTInj, isApplyingFault, MILESTONE_LABEL, orderMilestones, phaseWord, STEPS } from "./phases";
import { demoStatusFixture, milestoneFixture } from "./testFixtures";
import type { DemoPhase } from "./types";

const input = (phase: DemoPhase | null, extra: Partial<ControlInput> = {}, statusExtra = {}): ControlInput => ({
  status: phase === null ? null : demoStatusFixture({ phase, ...statusExtra }),
  connection: phase === null ? "connecting" : "ok",
  keyAccepted: true,
  frozenReason: null,
  ...extra,
});

describe("the enable table (SCREENS 4.10 item 2)", () => {
  test("Start: enabled only when idle, with the key and no evaluation run", () => {
    expect(controlState(input("idle")).start).toEqual({ enabled: true, reason: null });
    expect(controlState(input("idle", { keyAccepted: false })).start).toEqual({ enabled: false, reason: REASON.noKey });
    expect(controlState(input("idle", { frozenReason: REASON.evaluation })).start).toEqual({ enabled: false, reason: REASON.evaluation });
    expect(controlState(input("blocked")).start).toEqual({ enabled: false, reason: REASON.blocked });
    for (const phase of ["preparing", "warming_up", "fault_armed", "observing", "reporting", "resetting"] as const) {
      expect(controlState(input(phase)).start).toEqual({ enabled: false, reason: REASON.runInProgress });
    }
  });

  test("the reason lines read as SCREENS 4.10 says", () => {
    expect(REASON.noKey).toBe("Enter the demo key to use the controls.");
    expect(REASON.runInProgress).toBe("A run is in progress.");
    expect(REASON.blocked).toBe("The cluster is blocked. See the alert below.");
    expect(REASON.evaluation).toBe("An evaluation run is in progress.");
    expect(REASON.opensAfterWarmUp).toBe("Inject fault opens after warm-up.");
    expect(REASON.injected).toBe("The fault has been injected.");
    expect(REASON.nothingToAbort).toBe("Nothing to abort.");
    expect(REASON.resetting).toBe("The cluster is resetting.");
  });

  test("Inject fault: enabled exactly when X1 says fault_enabled and the key is accepted", () => {
    expect(controlState(input("fault_armed", {}, { fault_enabled: true })).inject).toEqual({ enabled: true, reason: null });
    expect(controlState(input("fault_armed", { keyAccepted: false }, { fault_enabled: true })).inject.enabled).toBe(false);
    expect(controlState(input("warming_up")).inject).toEqual({ enabled: false, reason: REASON.opensAfterWarmUp });
    expect(controlState(input("idle")).inject).toEqual({ enabled: false, reason: REASON.opensAfterWarmUp });
    const pressed = { milestones: [milestoneFixture("fault_pressed", "2026-12-08T10:00:00.000Z")] };
    expect(controlState(input("fault_armed", {}, pressed)).inject).toEqual({ enabled: false, reason: REASON.injected });
    expect(controlState(input("observing", {}, pressed)).inject).toEqual({ enabled: false, reason: REASON.injected });
    // The last run's milestones at idle do not make the next run's button say "injected".
    expect(controlState(input("idle", {}, pressed)).inject.reason).toBe(REASON.opensAfterWarmUp);
  });

  test("Abort: preparing to reporting with the key", () => {
    for (const phase of ["preparing", "warming_up", "fault_armed", "observing", "reporting"] as const) {
      expect(controlState(input(phase)).abort).toEqual({ enabled: true, reason: null });
    }
    expect(controlState(input("resetting")).abort).toEqual({ enabled: false, reason: REASON.resetting });
    expect(controlState(input("idle")).abort).toEqual({ enabled: false, reason: REASON.nothingToAbort });
    expect(controlState(input("blocked")).abort).toEqual({ enabled: false, reason: REASON.nothingToAbort });
    expect(controlState(input("observing", { keyAccepted: false })).abort).toEqual({ enabled: false, reason: REASON.noKey });
  });

  test("lost contact: Start and Inject disabled, Abort as the last phase allowed, never idle", () => {
    const lost = controlState(input("observing", { connection: "lost" }, { fault_enabled: true }));
    expect(lost.start).toEqual({ enabled: false, reason: REASON.lostContact });
    expect(lost.inject).toEqual({ enabled: false, reason: REASON.lostContact });
    expect(lost.abort.enabled).toBe(true);
    const lostIdle = controlState(input("idle", { connection: "lost" }));
    expect(lostIdle.start.enabled).toBe(false);
    expect(controlState(input("resetting", { connection: "lost" })).abort.enabled).toBe(false);
  });

  test("the read freeze stops X3 to X6: every button disabled with the freeze reason (SCREENS 1.6)", () => {
    const frozen = controlState(input("fault_armed", { frozenReason: "Paused." }, { fault_enabled: true }));
    expect(frozen).toEqual({ start: { enabled: false, reason: "Paused." }, inject: { enabled: false, reason: "Paused." }, abort: { enabled: false, reason: "Paused." } });
  });

  test("connecting: nothing is enabled", () => {
    const connecting = controlState(input(null));
    expect([connecting.start.enabled, connecting.inject.enabled, connecting.abort.enabled]).toEqual([false, false, false]);
    expect(connecting.start.reason).toBe(REASON.connecting);
  });
});

describe("the countdown (SCREENS 4.10 item 2)", () => {
  const deadline = "2026-12-08T10:03:00.000Z";
  const armed = demoStatusFixture({ phase: "fault_armed", fault_enabled: true, fault_deadline: deadline });
  const deadlineMs = Date.parse(deadline);
  const local = new Intl.DateTimeFormat("en-MY", { timeStyle: "medium" }).format(new Date(deadline));

  test("names the time and the seconds left, rounded up", () => {
    expect(countdownLine(armed, deadlineMs - 41_500)).toBe(`Inject the fault by ${local} or the run stops by itself (42 s left)`);
  });

  test("never goes below 0", () => {
    expect(countdownLine(armed, deadlineMs + 5000)).toContain("(0 s left)");
  });

  test("only while fault_armed and the fault is still open", () => {
    expect(countdownLine({ ...armed, phase: "observing" }, deadlineMs - 1000)).toBeNull();
    expect(countdownLine({ ...armed, fault_enabled: false }, deadlineMs - 1000)).toBeNull();
    expect(countdownLine(null, 0)).toBeNull();
  });
});

describe("milestones", () => {
  test("all of them, sorted by at, not by arrival; a second promotion is listed too", () => {
    const ordered = orderMilestones([
      milestoneFixture("load_started", "2026-12-08T10:00:00.000Z", -60),
      milestoneFixture("fault_injected", "2026-12-08T10:01:00.000Z", 0),
      milestoneFixture("promotion", "2026-12-08T10:01:20.000Z", 20),
      milestoneFixture("act", "2026-12-08T10:01:05.000Z", 5),
      milestoneFixture("promotion", "2026-12-08T10:01:19.500Z", 19.5),
    ]);
    expect(ordered.map((m) => [m.kind, m.t_inj_s])).toEqual([
      ["load_started", -60],
      ["fault_injected", 0],
      ["act", 5],
      ["promotion", 19.5],
      ["promotion", 20],
    ]);
  });

  test("equal times keep X1's order", () => {
    const at = "2026-12-08T10:01:00.000Z";
    const ordered = orderMilestones([milestoneFixture("fault_injected", at, 0), milestoneFixture("act", at, 0), milestoneFixture("load_started", "2026-12-08T10:00:00.000Z", -60)]);
    expect(ordered.map((m) => m.kind)).toEqual(["load_started", "fault_injected", "act"]);
  });

  test("every kind has its long label", () => {
    expect(MILESTONE_LABEL.fault_injected).toBe("Fault reached the primary");
    expect(MILESTONE_LABEL.first_ack_after_promotion).toBe("First transfer after promotion");
    expect(MILESTONE_LABEL.recommended).toBe("Control plane recommended a switchover");
    expect(Object.keys(MILESTONE_LABEL)).toHaveLength(12);
  });

  test("seconds from injection read +12.4 s, -3.0 s or blank", () => {
    expect(formatTInj(12.4)).toBe("+12.4 s");
    expect(formatTInj(-3)).toBe("-3.0 s");
    expect(formatTInj(0)).toBe("+0.0 s");
    expect(formatTInj(null)).toBe("");
  });

  test("applying: between the press and the injection only", () => {
    const pressed = milestoneFixture("fault_pressed", "2026-12-08T10:01:00.000Z");
    expect(isApplyingFault(demoStatusFixture({ phase: "fault_armed", milestones: [pressed] }))).toBe(true);
    expect(isApplyingFault(demoStatusFixture({ phase: "observing", milestones: [pressed, milestoneFixture("fault_injected", "2026-12-08T10:01:09.000Z", 0)] }))).toBe(false);
    expect(isApplyingFault(demoStatusFixture({ phase: "fault_armed" }))).toBe(false);
  });
});

describe("steps", () => {
  test("six steps in order", () => {
    expect(STEPS.map((step) => step.label)).toEqual(["Preparing", "Warming up", "Ready for fault", "Fault on", "Reporting", "Resetting"]);
  });

  test("the live region's words", () => {
    expect(phaseWord("observing")).toBe("Fault on");
    expect(phaseWord("idle")).toBe("No run");
    expect(phaseWord("blocked")).toBe("Blocked");
  });

  test("elapsed time is m:ss", () => {
    expect(formatElapsed(102_400)).toBe("1:42");
    expect(formatElapsed(5_000)).toBe("0:05");
    expect(formatElapsed(-10)).toBe("0:00");
  });
});

describe("recommend arm labels (SCREENS 4.10.x, R0 rulings 5)", () => {
  test("ARM_LABEL names the third arm Recommend", async () => {
    const { ARM_LABEL } = await import("./report");
    expect(ARM_LABEL).toEqual({ reactive: "Reactive", proactive: "Proactive", recommend: "Recommend" });
  });
});
