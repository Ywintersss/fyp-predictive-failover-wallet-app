import { delay, http, HttpResponse, type HttpHandler } from "msw";
import type { DemoArm, DemoEndReason, DemoPhase, DemoReport, DemoScenario, DemoStatus, GhostRun, LiveFeed, LiveSample, LiveSecond, Milestone, MilestoneKind, Recommendation } from "../demo/types";
import { errorBody, SLOW_MS } from "./handlers";
import type { Scenario } from "./scenarios";

/**
 * Mock Experiment Control API (SCREENS 2.3): a simulated demo run on a compressed clock.
 * Start moves through preparing and warming_up in seconds, Inject fault opens, and the run
 * passes observing, reporting (with a report) and resetting, back to idle. Everything is
 * computed from the clock on each request, so tests step through it with a fake clock.
 * A recommend run (D608, D609) raises one recommendation soon after the injection; the mock
 * decision route honours approve, decline, expiry and a 409 once the window has closed.
 */

/** X3 to X6 accept this key in mock mode. */
export const DEMO_MOCK_KEY = "demo";

export const DEMO_MOCK_TIMING = {
  preparingMs: 2000,
  warmingMs: 4000,
  faultDeadlineMs: 30_000,
  /** Fault press to injection (about 9 s on EKS, plan 11.4 fact 4). */
  injectDelayMs: 1500,
  /** Injection to the first promotion line. */
  promotionMs: 3000,
  /** Injection to window_closed (83.041 s in a real run). */
  observingMs: 8000,
  reportingMs: 2000,
  resettingMs: 3000,
  /** Recommend arm: injection to the evaluation that reached 0.25 (raised_at). */
  recommendRaiseMs: 1000,
  /** raised_at to offered_at: demo-run.sh's poll and exec. */
  recommendOfferLagMs: 200,
  /** The decision window from offered_at (15 s in a real run) ... */
  decisionWindowMs: 5000,
  /** ... capped at injection + this (35 s in a real run). */
  decisionCapMs: 6000,
  /** Press to decided_at: when demo-run.sh sees the decision file. */
  decisionSeenMs: 200,
  /** decided_at to the new primary and switchover ok. */
  switchoverMs: 1000,
  /** Recommend without an approval on slow-then-crash: Patroni's own failover, after the window. */
  reactivePromotionMs: 7000,
} as const;

const T = DEMO_MOCK_TIMING;
const WRONG_KEY_LIMIT = 5;
const LOCKOUT_MS = 60_000;
const ABORT_MESSAGE = "Abort requested; the run is stopping and resetting.";
const DEADLINE_MESSAGE = "Inject fault not pressed within 30 s. The run stopped by itself.";
/** The real reset's last phase line, which X1 still holds at idle after a completed run (D605). */
const RESET_MESSAGE = "killed member back, switchback to patroni-0, 60 s of quiet";
const LIVE: ReadonlySet<DemoPhase> = new Set<DemoPhase>(["warming_up", "fault_armed", "observing", "reporting"]);
const ARMS: readonly DemoArm[] = ["reactive", "proactive", "recommend"];
const APPROVAL_SENT = "Approval sent; the switchover starts in a moment.";
const DECLINE_SENT = "Decline sent.";
/** The proactive and recommend arms run at 0.25; reactive logs only (null). */
const thetaOf = (arm: DemoArm | undefined | null): number | null => (arm === "proactive" || arm === "recommend" ? 0.25 : null);
const SCENARIOS: readonly DemoScenario[] = ["slow-then-crash", "slow-recovers"];

type Decision = { decision: "approve" | "decline"; at: number };
type Run = { runId: string; arm: DemoArm; scenario: DemoScenario; startMs: number; pressMs: number | null; abortMs: number | null; decision: Decision | null };
type Segment = { phase: DemoPhase; from: number };
type Timeline = { segments: Segment[]; endAt: number; endReason: DemoEndReason; message: string | null; injMs: number | null };
type Event = { kind: MilestoneKind; at: number; visibleFrom: number };
type Finished = {
  run: Run;
  endedAt: number;
  endReason: DemoEndReason;
  message: string | null;
  milestones: Milestone[];
  report: DemoReport | null;
  recommendation: Recommendation | null;
};

const iso = (ms: number) => new Date(ms).toISOString();
const round3 = (value: number) => Math.round(value * 1000) / 1000;
/** When demo-run.sh saw the decision; null without one. */
const decidedAt = (run: Run): number | null => (run.decision === null ? null : run.decision.at + T.decisionSeenMs);
const approved = (run: Run): boolean => run.decision?.decision === "approve";

/** A switchover on slow-recovers is a false failover: proactive always, recommend when approved. */
const outcomeOf = (run: Run): DemoReport["outcome"] =>
  run.scenario === "slow-then-crash" ? "failover" : run.arm === "proactive" || (run.arm === "recommend" && approved(run)) ? "false_failover" : "no_failover";

/** The first promotion line's time, or null when nothing is promoted. */
const promotionAt = (run: Run, inj: number): number | null => {
  if (outcomeOf(run) === "no_failover") return null;
  if (run.arm !== "recommend") return inj + T.promotionMs;
  const decided = decidedAt(run);
  return approved(run) && decided !== null ? decided + T.switchoverMs : inj + T.reactivePromotionMs;
};

/** The first failed transfer and the first ack after promotion, or null without a failover. */
const failWindowOf = (run: Run, inj: number): { failedAt: number; ackAt: number } | null => {
  const promo = promotionAt(run, inj);
  if (promo === null) return null;
  return run.arm === "recommend" ? { failedAt: promo - 500, ackAt: promo + 600 } : { failedAt: inj + 2500, ackAt: inj + T.promotionMs + 600 };
};

/** The recommend arm's times from the injection (D609, compressed). */
const recommendTimes = (inj: number) => {
  const raised = inj + T.recommendRaiseMs;
  const offered = raised + T.recommendOfferLagMs;
  return { raised, offered, deadline: Math.min(offered + T.decisionWindowMs, inj + T.decisionCapMs) };
};

/**
 * X1's recommendation at t: null until offered; pending; approved or declined once seen;
 * expired at the deadline, or at an abort while pending (the trap sends it once as expired).
 */
const recommendationAt = (run: Run, timeline: Timeline, t: number): Recommendation | null => {
  const inj = timeline.injMs;
  if (run.arm !== "recommend" || inj === null) return null;
  const { raised, offered, deadline } = recommendTimes(inj);
  if (t < offered || (run.abortMs !== null && run.abortMs < offered)) return null;
  const base: Recommendation = { raised_at: iso(raised), offered_at: iso(offered), score: 0.27, theta: 0.25, deadline: iso(deadline), state: "pending", decided_at: null, switchover: null };
  const decided = decidedAt(run);
  if (decided !== null && decided <= t && run.decision !== null) {
    if (run.decision.decision === "decline") return { ...base, state: "declined", decided_at: iso(decided) };
    return { ...base, state: "approved", decided_at: iso(decided), switchover: t >= decided + T.switchoverMs ? "ok" : null };
  }
  if (t >= deadline || (run.abortMs !== null && t >= run.abortMs)) return { ...base, state: "expired" };
  return base;
};

/** The phases a run passes through, and how and when it ends. */
const timelineOf = (run: Run): Timeline => {
  const warmStart = run.startMs + T.preparingMs;
  const armedAt = warmStart + T.warmingMs;
  const deadline = armedAt + T.faultDeadlineMs;
  const segments: Segment[] = [
    { phase: "preparing", from: run.startMs },
    { phase: "warming_up", from: warmStart },
    { phase: "fault_armed", from: armedAt },
  ];
  let timeline: Timeline;
  if (run.pressMs !== null) {
    const injMs = run.pressMs + T.injectDelayMs;
    const observeEnd = injMs + T.observingMs;
    const reportEnd = observeEnd + T.reportingMs;
    segments.push({ phase: "observing", from: injMs }, { phase: "reporting", from: observeEnd }, { phase: "resetting", from: reportEnd });
    timeline = { segments, endAt: reportEnd + T.resettingMs, endReason: "completed", message: RESET_MESSAGE, injMs };
  } else {
    segments.push({ phase: "resetting", from: deadline });
    timeline = { segments, endAt: deadline + T.resettingMs, endReason: "aborted", message: DEADLINE_MESSAGE, injMs: null };
  }
  if (run.abortMs === null || run.abortMs >= timeline.endAt) return timeline;
  // Abort: everything from the press on that had not happened yet never happens.
  const abortMs = run.abortMs;
  const kept = timeline.segments.filter((segment) => segment.from < abortMs && segment.phase !== "resetting");
  return {
    segments: [...kept, { phase: "resetting", from: abortMs }],
    endAt: abortMs + T.resettingMs,
    endReason: "aborted",
    message: ABORT_MESSAGE,
    injMs: timeline.injMs !== null && timeline.injMs < abortMs ? timeline.injMs : null,
  };
};

const phaseAt = (timeline: Timeline, t: number): Segment => {
  let current = timeline.segments[0] as Segment;
  for (const segment of timeline.segments) if (segment.from <= t) current = segment;
  return current;
};

/** Every milestone of a run with the time it becomes visible; some arrive late, in reporting. */
const eventsOf = (run: Run, timeline: Timeline): Event[] => {
  const warmStart = run.startMs + T.preparingMs;
  const armedAt = warmStart + T.warmingMs;
  const cutoff = run.abortMs ?? Number.POSITIVE_INFINITY;
  const events: Event[] = [];
  const add = (kind: MilestoneKind, at: number, visibleFrom = at) => {
    // An abort stops everything that had not happened yet.
    if (at < cutoff) events.push({ kind, at, visibleFrom });
  };
  add("load_started", warmStart);
  add("fault_ready", armedAt);
  if (run.pressMs !== null) add("fault_pressed", run.pressMs);
  const inj = timeline.injMs;
  if (inj === null) return events;
  const observeEnd = inj + T.observingMs;
  const promo = promotionAt(run, inj);
  const fails = failWindowOf(run, inj);
  add("fault_injected", inj);
  if (run.arm === "recommend") {
    const { raised, offered } = recommendTimes(inj);
    // Sent when demo-run.sh sees the crossing, placed at the evaluation's own time.
    if (run.abortMs === null || offered < run.abortMs) add("recommended", raised, offered);
    // The script's own act: when the switchover request starts (log mode writes no act lines).
    const decided = decidedAt(run);
    if (approved(run) && decided !== null) add("act", decided);
  }
  if (promo !== null) add("promotion", promo);
  // Read through exec: they arrive in reporting and are placed by their own times.
  if (run.arm === "proactive") add("act", inj + 1000, observeEnd);
  if (run.scenario === "slow-then-crash") add("primary_frozen", inj + 2000, observeEnd);
  if (promo !== null && fails !== null) {
    // The second promotion line (from patronictl history) replaces the first (plan 5.3).
    add("promotion", promo + 400, observeEnd);
    add("first_failed_write", fails.failedAt, observeEnd);
    add("first_ack_after_promotion", fails.ackAt, observeEnd);
  }
  add("window_closed", observeEnd, observeEnd);
  add("load_stopped", observeEnd + 500, observeEnd + 500);
  return events;
};

/** X1's milestone list at t: one entry per kind, the latest line winning, in arrival order. */
const milestonesAt = (run: Run, timeline: Timeline, t: number): Milestone[] => {
  const inj = timeline.injMs !== null && timeline.injMs <= t ? timeline.injMs : null;
  const visible = eventsOf(run, timeline)
    .filter((event) => event.visibleFrom <= t)
    .sort((a, b) => a.visibleFrom - b.visibleFrom || a.at - b.at);
  const byKind = new Map<MilestoneKind, Milestone>();
  for (const event of visible) {
    byKind.delete(event.kind);
    byKind.set(event.kind, { kind: event.kind, at: iso(event.at), t_inj_s: inj === null ? null : round3((event.at - inj) / 1000) });
  }
  return [...byKind.values()];
};

const reportOf = (run: Run, timeline: Timeline): DemoReport | null => {
  const inj = timeline.injMs;
  if (inj === null || timeline.endReason !== "completed") return null;
  const outcome = outcomeOf(run);
  const fails = failWindowOf(run, inj);
  const failedAt = fails?.failedAt ?? null;
  const ackAt = fails?.ackAt ?? null;
  return {
    run_id: run.runId,
    arm: run.arm,
    scenario: run.scenario,
    theta: thetaOf(run.arm),
    outcome,
    injected_at: iso(inj),
    window_s: 83.041,
    failed_transfers: outcome === "no_failover" ? 0 : 14,
    first_failed_at: failedAt === null ? null : iso(failedAt),
    first_ack_after_promotion_at: ackAt === null ? null : iso(ackAt),
    mttr_estimate_s: failedAt === null || ackAt === null ? null : round3((ackAt - failedAt) / 1000),
    promoted_member: outcome === "no_failover" ? null : "patroni-1",
    basis: "live_estimate",
    recommendation: recommendationAt(run, timeline, timeline.endAt),
  };
};

/** Made-up traffic: steady, then failures between the first failed write and the first ack. */
const secondsAt = (run: Run, timeline: Timeline, t: number): LiveSecond[] => {
  const warmStart = run.startMs + T.preparingMs;
  const inj = timeline.injMs;
  const stop = Math.min(t, inj === null ? timeline.endAt : inj + T.observingMs + 500, run.abortMs ?? Number.POSITIVE_INFINITY);
  const closed = Math.max(0, Math.floor((stop - warmStart) / 1000));
  const fails = inj === null ? null : failWindowOf(run, inj);
  const failing = (ms: number) => fails !== null && ms >= fails.failedAt && ms < fails.ackAt;
  return Array.from({ length: closed }, (_, k): LiveSecond => {
    const startOfSecond = warmStart + k * 1000;
    const fail = failing(startOfSecond) || failing(startOfSecond + 999);
    const slow = inj !== null && startOfSecond >= inj;
    return {
      t_s: k,
      transfers_ok: fail ? 4 : slow ? 18 + (k % 3) : 28 + (k % 5),
      transfers_failed: fail ? 22 : 0,
      reads_ok: fail ? 6 : 12,
      reads_failed: fail ? 6 : 0,
    };
  });
};

const samplesFor = (newest: LiveSecond | undefined): LiveSample[] => {
  if (newest === undefined) return [];
  const failing = newest.transfers_failed > 0;
  return Array.from({ length: 20 }, (_, i): LiveSample => {
    const op = i % 3 === 0 ? "balance_read" : "transfer";
    const outcome = failing ? (["timeout", "conn_error", "server_error", "ack"] as const)[i % 4] ?? "ack" : "ack";
    return { t_s: newest.t_s, op, outcome, latency_ms: outcome === "conn_error" ? null : 20 + ((i * 7) % 30) };
  });
};

const totalsOf = (seconds: LiveSecond[]): LiveSecond => {
  const newest = seconds[seconds.length - 1];
  const sum = (pick: (second: LiveSecond) => number) => seconds.reduce((total, second) => total + pick(second), 0);
  return {
    t_s: newest === undefined ? -1 : newest.t_s,
    transfers_ok: sum((s) => s.transfers_ok),
    transfers_failed: sum((s) => s.transfers_failed),
    reads_ok: sum((s) => s.reads_ok),
    reads_failed: sum((s) => s.reads_failed),
  };
};

const runIdFor = (startMs: number, counter: number): string =>
  `r-${iso(startMs).replace(/[-:]/g, "").replace(/\.\d+Z$/, "Z")}-d${counter.toString(16).padStart(3, "0")}`;

/**
 * X7 for tests, which have no Vite to serve public/ghosts/. The browser worker does not
 * register this: there the request bypasses MSW and Vite serves the committed file. A ghost
 * the loader does not know answers 404, as a missing static file would.
 */
export const createGhostHandlers = (load: (ghostId: string) => GhostRun | null): HttpHandler[] => [
  http.get("*/ghosts/:file", ({ params }) => {
    const file = String(params.file);
    const ghost = file.endsWith(".json") ? load(file.slice(0, -".json".length)) : null;
    return ghost ? HttpResponse.json(ghost) : new HttpResponse("Not found", { status: 404 });
  }),
];

export type DemoHandlerOptions = { scenario?: () => Scenario; now?: () => number; slowMs?: number };

export const createDemoHandlers = ({ scenario = () => "normal", now = () => Date.now(), slowMs = SLOW_MS }: DemoHandlerOptions = {}): HttpHandler[] => {
  let run: Run | null = null;
  let finished: Finished | null = null;
  let idleSince = now();
  let counter = 0;
  let wrongKeys: number[] = [];
  let lockedUntil = 0;

  /** Turns a run that has ended into the "last run" shown while idle. */
  const settle = (t: number): void => {
    if (run === null) return;
    const timeline = timelineOf(run);
    if (t < timeline.endAt) return;
    finished = {
      run,
      endedAt: timeline.endAt,
      endReason: timeline.endReason,
      message: timeline.message,
      milestones: milestonesAt(run, timeline, timeline.endAt),
      report: reportOf(run, timeline),
      recommendation: recommendationAt(run, timeline, timeline.endAt),
    };
    idleSince = timeline.endAt;
    run = null;
  };

  const statusAt = (t: number): DemoStatus => {
    settle(t);
    if (run === null) {
      const last = finished;
      return {
        run_id: last?.run.runId ?? null,
        phase: "idle",
        phase_since: iso(idleSince),
        arm: last?.run.arm ?? null,
        scenario: last?.run.scenario ?? null,
        theta: thetaOf(last?.run.arm),
        fault_enabled: false,
        fault_deadline: null,
        milestones: last?.milestones ?? [],
        end_reason: last?.endReason ?? null,
        message: last?.message ?? null,
        report: last?.report ?? null,
        checked_at: iso(t),
        // Kept after the run like the report, until the next Start.
        recommendation: last?.recommendation ?? null,
      };
    }
    const timeline = timelineOf(run);
    const segment = phaseAt(timeline, t);
    const armedAt = run.startMs + T.preparingMs + T.warmingMs;
    const deadline = armedAt + T.faultDeadlineMs;
    const reporting = segment.phase === "reporting" || segment.phase === "resetting";
    return {
      // The run ID arrives in warming_up; phase lines come before it (plan 5.3).
      run_id: segment.phase === "preparing" ? null : run.runId,
      phase: segment.phase,
      phase_since: iso(segment.from),
      arm: run.arm,
      scenario: run.scenario,
      theta: thetaOf(run.arm),
      fault_enabled: segment.phase === "fault_armed" && run.pressMs === null && t < deadline,
      fault_deadline: t >= armedAt ? iso(deadline) : null,
      milestones: milestonesAt(run, timeline, t),
      end_reason: null,
      message: run.abortMs !== null ? ABORT_MESSAGE : segment.phase === "resetting" && run.pressMs === null ? DEADLINE_MESSAGE : null,
      // The report of the last finished run is kept until the next Start.
      report: reporting ? reportOf(run, timeline) : null,
      checked_at: iso(t),
      recommendation: recommendationAt(run, timeline, t),
    };
  };

  const fail = (status: number, code: Parameters<typeof errorBody>[0], message: string) => HttpResponse.json(errorBody(code, message), { status });

  /** The existing failure scenarios (SCREENS 2.3) apply to the demo routes too. */
  const guarded =
    (resolver: (request: Request) => Promise<Response> | Response) =>
    async ({ request }: { request: Request }): Promise<Response> => {
      const current = scenario();
      if (current === "slow") await delay(slowMs);
      if (current === "timeout") await delay("infinite");
      if (current === "network-error") return HttpResponse.error();
      return resolver(request);
    };

  /** D378: missing header 422 (not counted), lockout 429 (a correct key too), wrong key 401 (counted). */
  const keyed =
    (resolver: (request: Request, t: number) => Promise<Response> | Response) =>
    async (request: Request): Promise<Response> => {
      const t = now();
      const key = request.headers.get("X-Demo-Key");
      if (key === null) return fail(422, "VALIDATION_ERROR", "X-Demo-Key header is required.");
      if (t < lockedUntil) return fail(429, "DEMO_RATE_LIMITED", "Too many wrong keys. Try again in a minute.");
      if (key !== DEMO_MOCK_KEY) {
        wrongKeys = [...wrongKeys.filter((at) => t - at < LOCKOUT_MS), t];
        if (wrongKeys.length >= WRONG_KEY_LIMIT) {
          lockedUntil = t + LOCKOUT_MS;
          wrongKeys = [];
        }
        return fail(401, "DEMO_BAD_KEY", "The demo key is not valid.");
      }
      return resolver(request, t);
    };

  const readBody = async (request: Request): Promise<unknown> => {
    try {
      return await request.json();
    } catch (error) {
      console.warn("[mock] demo request body is not JSON", error);
      return undefined;
    }
  };

  return [
    http.get("*/api/demo/status", guarded(() => HttpResponse.json(statusAt(now())))),
    http.get(
      "*/api/demo/live",
      guarded((request) => {
        const t = now();
        const status = statusAt(t);
        if (run === null || !LIVE.has(status.phase) || status.run_id === null) return fail(404, "DEMO_NOT_RUNNING", "No demo run is live.");
        const raw = new URL(request.url).searchParams.get("after_s");
        const afterS = raw === null ? null : parseInt(raw, 10);
        if (raw !== null && (afterS === null || String(afterS) !== raw)) return fail(422, "VALIDATION_ERROR", "after_s must be an integer.");
        const all = secondsAt(run, timelineOf(run), t);
        const feed: LiveFeed = {
          run_id: run.runId,
          mode: "demo",
          seconds: afterS === null ? all : all.filter((second) => second.t_s > afterS),
          samples: samplesFor(all[all.length - 1]),
          totals: totalsOf(all),
          checked_at: iso(t),
        };
        return HttpResponse.json(feed);
      }),
    ),
    http.get("*/api/demo/auth", guarded(keyed(() => new HttpResponse(null, { status: 204 })))),
    http.post(
      "*/api/demo/runs",
      guarded(
        keyed(async (request, t) => {
          const body = await readBody(request);
          const fields = typeof body === "object" && body !== null ? (body as Record<string, unknown>) : {};
          const arm = ARMS.find((value) => value === fields.arm);
          const scenarioName = SCENARIOS.find((value) => value === fields.scenario);
          if (arm === undefined || scenarioName === undefined) return fail(422, "VALIDATION_ERROR", "arm and scenario are required.");
          settle(t);
          if (run !== null) return fail(409, "DEMO_BUSY", "Another demo run is in progress.");
          counter += 1;
          run = { runId: runIdFor(t, counter), arm, scenario: scenarioName, startMs: t, pressMs: null, abortMs: null, decision: null };
          finished = null;
          return HttpResponse.json(statusAt(t), { status: 202 });
        }),
      ),
    ),
    http.post(
      "*/api/demo/runs/current/fault",
      guarded(
        keyed((_request, t) => {
          const status = statusAt(t);
          if (run === null || !status.fault_enabled) return fail(409, "DEMO_WRONG_PHASE", "Inject fault is open only while the run is ready for it.");
          run = { ...run, pressMs: t };
          return HttpResponse.json(statusAt(t), { status: 202 });
        }),
      ),
    ),
    http.post(
      "*/api/demo/runs/current/abort",
      guarded(
        keyed((_request, t) => {
          const status = statusAt(t);
          const abortable = status.phase !== "idle" && status.phase !== "blocked" && status.phase !== "resetting";
          if (run === null || !abortable || run.abortMs !== null) return fail(409, "DEMO_NOT_RUNNING", "There is no run to abort.");
          run = { ...run, abortMs: t };
          return HttpResponse.json(statusAt(t), { status: 202 });
        }),
      ),
    ),
    // X8 (SCREENS 4.10.x): one decision per run, only while a recommendation is pending.
    http.post(
      "*/api/demo/runs/current/decision",
      guarded(
        keyed(async (request, t) => {
          const body = await readBody(request);
          const fields = typeof body === "object" && body !== null ? (body as Record<string, unknown>) : {};
          const decision = fields.decision === "approve" || fields.decision === "decline" ? fields.decision : null;
          if (decision === null || Object.keys(fields).length !== 1) return fail(422, "VALIDATION_ERROR", "decision must be approve or decline.");
          const current = statusAt(t).recommendation ?? null;
          if (run === null || current === null || current.state === "too_late") return fail(409, "DEMO_WRONG_PHASE", "No recommendation is waiting for a decision.");
          if (run.decision !== null) return fail(409, "DEMO_WRONG_PHASE", "A decision was already sent.");
          if (current.state !== "pending") return fail(409, "DEMO_WRONG_PHASE", "The decision window is closed.");
          run = { ...run, decision: { decision, at: t } };
          return HttpResponse.json({ ...statusAt(t), message: decision === "approve" ? APPROVAL_SENT : DECLINE_SENT }, { status: 202 });
        }),
      ),
    ),
  ];
};
