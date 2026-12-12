import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { ApiContext } from "../app/ApiContext";
import type { RunStatus } from "../app/runStatus";
import { ToastProvider } from "../components/feedback/Toast";
import { requestLog, server, testApiClient } from "../test/server";
import type { ReactNode } from "react";
import { saveDemoKey } from "./keyStore";
import { RecommendationCard, type RecommendationCardProps } from "./RecommendationCard";
import { demoStatusFixture, milestoneFixture } from "./testFixtures";
import type { DemoStatus, Recommendation } from "./types";

const KEY = "the-demo-key-123";
const INJECTED = "2026-12-08T10:02:00.000Z";
const CHECKED = "2026-12-08T10:02:20.000Z";

const run = vi.hoisted(() => ({ known: true, running: false }));
vi.mock("../app/runStatus", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../app/runStatus")>();
  const status = (): RunStatus => ({ known: run.known, running: run.running, demoRunning: true, reachable: true, runId: null, endsAt: null, checkedAt: null });
  return {
    ...actual,
    useRunStatus: status,
    useFrozen: () => !run.known || run.running,
    useFreezeReason: () => (run.running ? actual.RUN_LOCK_REASON : run.known ? null : "Checking for an experiment run."),
  };
});

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(CHECKED));
});
afterEach(() => {
  vi.useRealTimers();
  run.known = true;
  run.running = false;
});

const envelope = (code: string, message = "why") => ({ error: { code, message, retryable: false, request_id: "r-8" } });

const pending = (overrides: Partial<Recommendation> = {}): Recommendation => ({
  raised_at: "2026-12-08T10:02:16.240Z",
  offered_at: "2026-12-08T10:02:17.000Z",
  score: 0.2731,
  theta: 0.25,
  deadline: "2026-12-08T10:02:32.000Z",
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
    checked_at: CHECKED,
    ...overrides,
  });

/** The page's providers: the API client, and the toasts the debug block's copy button uses. */
const wrap = (card: ReactNode) => (
  <ApiContext.Provider value={testApiClient(100)}>
    <ToastProvider>{card}</ToastProvider>
  </ApiContext.Provider>
);

const renderCard = (props: Partial<RecommendationCardProps> = {}) => {
  const onStatus = vi.fn();
  const all: RecommendationCardProps = { status: held({ recommendation: pending() }), onStatus, nowMs: Date.now(), ...props };
  const view = render(wrap(<RecommendationCard {...all} />));
  return { ...view, onStatus, props: all };
};
const button = (name: string) => screen.getByRole("button", { name });
const POSTS = (entry: string) => entry.startsWith("POST ");

describe("which states show (SCREENS 4.10.x item 2)", () => {
  test("no card for a reactive or proactive run", () => {
    renderCard({ status: held({ arm: "proactive", recommendation: pending() }) });
    expect(screen.queryByRole("heading")).toBeNull();
    expect(screen.queryByRole("button")).toBeNull();
  });

  test("waiting before a recommendation", () => {
    renderCard({ status: held() });
    expect(screen.getByText("Waiting for the control plane's recommendation.")).toBeInTheDocument();
    expect(screen.queryByRole("button")).toBeNull();
  });

  test("window closed and none raised", () => {
    renderCard({ status: held({ phase: "reporting", milestones: [milestoneFixture("window_closed", "2026-12-08T10:03:23.041Z", 83.041)] }) });
    expect(screen.getByText("The score stayed below 0.25, so no switchover was recommended.")).toBeInTheDocument();
  });

  test("pending: title, body, countdown and both buttons, no confirm dialog", () => {
    saveDemoKey(KEY);
    renderCard();
    expect(screen.getByRole("heading", { name: "Switchover recommended" })).toBeInTheDocument();
    expect(screen.getByText("The health score reached 0.273 (threshold 0.25) 16.2 s after the fault.")).toBeInTheDocument();
    expect(screen.getByText("12 s left to decide")).toBeInTheDocument();
    expect(button("Approve switchover")).toBeEnabled();
    expect(button("Decline")).toBeEnabled();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  test.each([
    [pending({ state: "approved", decided_at: "2026-12-08T10:02:21.360Z", switchover: null }), "Approved", ["Approved 4.4 s after the recommendation.", "Switchover in progress."]],
    [pending({ state: "approved", decided_at: "2026-12-08T10:02:21.360Z", switchover: "ok" }), "Approved", ["Switchover done."]],
    [pending({ state: "approved", decided_at: "2026-12-08T10:02:21.360Z", switchover: "failed" }), "Approved", ["The switchover request failed. Patroni handles any failure itself."]],
    [pending({ state: "declined", decided_at: "2026-12-08T10:02:19.000Z" }), "Declined", ["Declined 2.0 s after the recommendation. No switchover was made; Patroni handles any failure itself."]],
    [pending({ state: "expired" }), "No decision", ["Nobody decided within the window, so nothing was done. Patroni handles any failure itself."]],
    [
      pending({ state: "too_late", raised_at: "2026-12-08T10:02:36.000Z", offered_at: null, deadline: null }),
      "Too late",
      ["The score reached 0.25 36.0 s after the fault, too close to the freeze to ask for approval. No recommendation was offered."],
    ],
  ])("%#: chip %s and its lines, no buttons", (recommendation, chip, lines) => {
    renderCard({ status: held({ recommendation }) });
    expect(screen.getByText(chip)).toBeInTheDocument();
    for (const line of lines) expect(screen.getByText(line)).toBeInTheDocument();
    expect(screen.queryByRole("button")).toBeNull();
  });
});

describe("the countdown", () => {
  test("ticks with nowMs, never below 0, and disables both buttons at 0", () => {
    saveDemoKey(KEY);
    const { rerender, props } = renderCard();
    const at = (iso: string) => wrap(<RecommendationCard {...props} nowMs={new Date(iso).getTime()} />);
    rerender(at("2026-12-08T10:02:25.300Z"));
    expect(screen.getByText("7 s left to decide")).toBeInTheDocument();
    rerender(at("2026-12-08T10:02:45.000Z"));
    expect(screen.getByText("0 s left to decide")).toBeInTheDocument();
    expect(button("Approve switchover")).toBeDisabled();
    expect(button("Decline")).toBeDisabled();
  });

  test("corrects the browser clock by the offset to X1's checked_at", () => {
    saveDemoKey(KEY);
    // The browser runs 3 s ahead of the server: the status arrived at 10:02:23 browser time.
    vi.setSystemTime(new Date("2026-12-08T10:02:23.000Z"));
    renderCard({ nowMs: new Date("2026-12-08T10:02:23.000Z").getTime() });
    expect(screen.getByText("12 s left to decide")).toBeInTheDocument();
  });
});

describe("the decision (X8)", () => {
  test("without an accepted key both buttons are disabled with the reason", () => {
    renderCard();
    expect(button("Approve switchover")).toBeDisabled();
    expect(button("Decline")).toBeDisabled();
    expect(screen.getAllByText("Enter the demo key to decide.").length).toBeGreaterThanOrEqual(1);
  });

  test("during a read freeze both buttons are disabled and nothing is sent", () => {
    saveDemoKey(KEY);
    run.running = true;
    renderCard();
    expect(button("Approve switchover")).toBeDisabled();
    fireEvent.click(button("Approve switchover"));
    expect(requestLog.filter(POSTS)).toEqual([]);
  });

  test.each([
    ["Approve switchover", "approve"],
    ["Decline", "decline"],
  ] as const)("%s sends {decision: %s} once with the key, shows the 202 at once, then waits for the next poll", async (name, decision) => {
    saveDemoKey(KEY);
    let seen: { key: string | null; body: unknown } | null = null;
    const answer = held({ recommendation: pending(), checked_at: "2026-12-08T10:02:20.500Z", message: "Decline sent." });
    server.use(
      http.post("*/api/demo/runs/current/decision", async ({ request }) => {
        seen = { key: request.headers.get("X-Demo-Key"), body: await request.json() };
        return HttpResponse.json(answer, { status: 202 });
      }),
    );
    const { onStatus, rerender, props } = renderCard();
    fireEvent.click(button(name));
    await waitFor(() => expect(onStatus).toHaveBeenCalledWith(answer));
    expect(seen).toEqual({ key: KEY, body: { decision } });
    // The page now shows the 202 body: both buttons stay disabled until the next poll.
    rerender(wrap(<RecommendationCard {...props} status={answer} />));
    expect(button("Approve switchover")).toBeDisabled();
    expect(button("Decline")).toBeDisabled();
    rerender(wrap(<RecommendationCard {...props} status={{ ...answer, checked_at: "2026-12-08T10:02:21.000Z" }} />));
    expect(button("Approve switchover")).toBeEnabled();
    expect(requestLog.filter(POSTS)).toEqual(["POST /api/demo/runs/current/decision"]);
  });

  test("409 DEMO_WRONG_PHASE: the closed-window warning with the server's message", async () => {
    saveDemoKey(KEY);
    server.use(http.post("*/api/demo/runs/current/decision", () => HttpResponse.json(envelope("DEMO_WRONG_PHASE", "A decision was already sent."), { status: 409 })));
    renderCard();
    fireEvent.click(button("Decline"));
    expect(await screen.findByText("The decision window has closed.")).toBeInTheDocument();
    expect(screen.getByText("A decision was already sent.")).toBeInTheDocument();
    expect(screen.getByText("POST /api/demo/runs/current/decision")).toBeInTheDocument();
  });

  test("401 forgets the key; nothing is repeated", async () => {
    saveDemoKey(KEY);
    server.use(http.post("*/api/demo/runs/current/decision", () => HttpResponse.json(envelope("DEMO_BAD_KEY"), { status: 401 })));
    renderCard();
    fireEvent.click(button("Approve switchover"));
    expect(await screen.findByText("Key not accepted. Check it and try again.")).toBeInTheDocument();
    await act(async () => undefined);
    expect(requestLog.filter(POSTS)).toEqual(["POST /api/demo/runs/current/decision"]);
    expect(button("Approve switchover")).toBeDisabled();
  });

  test.each([
    [429, "DEMO_RATE_LIMITED", "Too many wrong keys. Controls unlock in a minute."],
    [422, "VALIDATION_ERROR", "No answer from the control API. Check the phase list before pressing again."],
  ])("%i %s is its alert", async (status, code, title) => {
    saveDemoKey(KEY);
    server.use(http.post("*/api/demo/runs/current/decision", () => HttpResponse.json(envelope(code), { status })));
    renderCard();
    fireEvent.click(button("Decline"));
    expect(await screen.findByText(title)).toBeInTheDocument();
  });
});
