import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { afterEach, describe, expect, test, vi } from "vitest";
import { ApiContext } from "../app/ApiContext";
import type { RunStatus } from "../app/runStatus";
import { ToastProvider } from "../components/feedback/Toast";
import { requestLog, server, testApiClient } from "../test/server";
import { useState } from "react";
import { DEFAULT_CHOICE, type RunChoice } from "./controls";
import { ControlsCard, type ControlsCardProps } from "./ControlsCard";
import { DEMO_KEY_STORAGE, saveDemoKey } from "./keyStore";
import { demoStatusFixture, milestoneFixture } from "./testFixtures";

const KEY = "the-demo-key-123";
const RECOMMEND_HELP =
  "The control plane recommends a switchover when the health score reaches 0.25. Anyone with the key can approve or decline it within 15 seconds. If nobody decides, nothing happens and Patroni deals with any failure itself.";

// The card reads the freeze itself (CC-054). Outside AppProviders nothing is frozen; these
// tests set L1's answer directly.
const run = vi.hoisted(() => ({ known: true, running: false }));
vi.mock("../app/runStatus", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../app/runStatus")>();
  const status = (): RunStatus => ({ known: run.known, running: run.running, demoRunning: false, reachable: true, runId: null, endsAt: null, checkedAt: null });
  return {
    ...actual,
    useRunStatus: status,
    useFrozen: () => !run.known || run.running,
    useFreezeReason: () => (run.running ? actual.RUN_LOCK_REASON : run.known ? null : "Checking for an experiment run."),
  };
});
afterEach(() => {
  run.known = true;
  run.running = false;
});
const envelope = (code: string, message = "why") => ({ error: { code, message, retryable: false, request_id: "r-7" } });
const POSTS = (entry: string) => entry.startsWith("POST ");

/** The page holds the choice; this stands in for it. */
const Harness = (props: Omit<ControlsCardProps, "choice" | "onChoice">) => {
  const [choice, setChoice] = useState<RunChoice>(DEFAULT_CHOICE);
  return <ControlsCard {...props} choice={choice} onChoice={setChoice} />;
};

const renderCard = (props: Partial<Omit<ControlsCardProps, "choice" | "onChoice">> = {}) => {
  const onStatus = vi.fn();
  const view = render(
    <ApiContext.Provider value={testApiClient(100)}>
      <ToastProvider>
        <Harness status={demoStatusFixture()} connection="ok" onStatus={onStatus} nowMs={Date.now()} {...props} />
      </ToastProvider>
    </ApiContext.Provider>,
  );
  return { ...view, onStatus };
};

const button = (name: string) => screen.getByRole("button", { name });

describe("the key field", () => {
  test("watching without a key: controls disabled with their reason lines", () => {
    renderCard();
    expect(button("Start")).toBeDisabled();
    expect(screen.getAllByText("Enter the demo key to use the controls.").length).toBeGreaterThanOrEqual(1);
  });

  test("a 204 stores the key in sessionStorage and shows Key accepted; no URL holds it", async () => {
    server.use(http.get("*/api/demo/auth", () => new HttpResponse(null, { status: 204 })));
    renderCard();
    fireEvent.change(screen.getByLabelText("Demo key"), { target: { value: KEY } });
    fireEvent.click(button("Check key"));
    expect(await screen.findByText("Key accepted")).toBeInTheDocument();
    expect(window.sessionStorage.getItem(DEMO_KEY_STORAGE)).toBe(KEY);
    expect(requestLog.join(" ")).not.toContain(KEY);
    expect(button("Start")).toBeEnabled();
  });

  test.each([
    [401, "DEMO_BAD_KEY", "Key not accepted. Check it and try again."],
    [429, "DEMO_RATE_LIMITED", "Too many wrong keys. Try again in a minute."],
  ])("%i shows its line and stores nothing", async (status, code, line) => {
    server.use(http.get("*/api/demo/auth", () => HttpResponse.json(envelope(code), { status })));
    renderCard();
    fireEvent.change(screen.getByLabelText("Demo key"), { target: { value: KEY } });
    fireEvent.click(button("Check key"));
    expect(await screen.findByText(line)).toBeInTheDocument();
    expect(window.sessionStorage.getItem(DEMO_KEY_STORAGE)).toBeNull();
  });

  test("the field is a password field that Show key toggles", () => {
    renderCard();
    const field = screen.getByLabelText("Demo key");
    expect(field).toHaveAttribute("type", "password");
    expect(field).toHaveAttribute("autocomplete", "off");
    fireEvent.click(button("Show key"));
    expect(field).toHaveAttribute("type", "text");
    expect(button("Show key")).toHaveAttribute("aria-pressed", "true");
  });

  test("Forget key clears it", () => {
    saveDemoKey(KEY);
    renderCard();
    fireEvent.click(button("Forget key"));
    expect(window.sessionStorage.getItem(DEMO_KEY_STORAGE)).toBeNull();
    expect(screen.getByLabelText("Demo key")).toBeInTheDocument();
  });
});

describe("the commands", () => {
  test("Start sends the chosen arm and scenario with the key and shows the 202 status at once", async () => {
    saveDemoKey(KEY);
    let seen: { key: string | null; body: unknown } | null = null;
    server.use(
      http.post("*/api/demo/runs", async ({ request }) => {
        seen = { key: request.headers.get("X-Demo-Key"), body: await request.json() };
        return HttpResponse.json(demoStatusFixture({ phase: "preparing" }), { status: 202 });
      }),
    );
    const { onStatus } = renderCard();
    fireEvent.click(screen.getByRole("radio", { name: "Reactive" }));
    fireEvent.click(screen.getByRole("radio", { name: "Slow, then recovers" }));
    fireEvent.click(button("Start"));
    await waitFor(() => expect(onStatus).toHaveBeenCalledWith(expect.objectContaining({ phase: "preparing" })));
    expect(seen).toEqual({ key: KEY, body: { arm: "reactive", scenario: "slow-recovers" } });
  });

  test("a 409 DEMO_BUSY is shown inline and nothing is repeated", async () => {
    saveDemoKey(KEY);
    server.use(http.post("*/api/demo/runs", () => HttpResponse.json(envelope("DEMO_BUSY"), { status: 409 })));
    renderCard();
    fireEvent.click(button("Start"));
    expect(await screen.findByText("Another run is in progress. Wait for it to finish.")).toBeInTheDocument();
    expect(requestLog.filter(POSTS)).toEqual(["POST /api/demo/runs"]);
    expect(window.sessionStorage.getItem(DEMO_KEY_STORAGE)).toBe(KEY);
  });

  test("a 401 from Inject fault clears the stored key", async () => {
    saveDemoKey(KEY);
    server.use(http.post("*/api/demo/runs/current/fault", () => HttpResponse.json(envelope("DEMO_BAD_KEY"), { status: 401 })));
    renderCard({ status: demoStatusFixture({ phase: "fault_armed", fault_enabled: true }) });
    fireEvent.click(button("Inject fault"));
    expect(await screen.findByText("Key not accepted. Check it and try again.")).toBeInTheDocument();
    expect(window.sessionStorage.getItem(DEMO_KEY_STORAGE)).toBeNull();
  });

  test("the debug block of a failed command never shows the key", async () => {
    saveDemoKey(KEY);
    server.use(http.post("*/api/demo/runs/current/fault", () => HttpResponse.json(envelope("DEMO_WRONG_PHASE", "pressed already"), { status: 409 })));
    const { container } = renderCard({ status: demoStatusFixture({ phase: "fault_armed", fault_enabled: true }) });
    fireEvent.click(button("Inject fault"));
    expect(await screen.findByText("The fault can't be injected now.")).toBeInTheDocument();
    expect(screen.getByText("pressed already")).toBeInTheDocument();
    expect(screen.getByText("POST /api/demo/runs/current/fault")).toBeInTheDocument();
    expect(container.textContent).not.toContain(KEY);
  });

  test("a timed-out press is the no-answer alert and is sent once", async () => {
    saveDemoKey(KEY);
    server.use(http.post("*/api/demo/runs", () => new Promise<Response>(() => undefined)));
    renderCard();
    fireEvent.click(button("Start"));
    expect(await screen.findByText("No answer from the control API. Check the phase list before pressing again.")).toBeInTheDocument();
    expect(requestLog.filter(POSTS)).toHaveLength(1);
  });
});

describe("the Abort dialog", () => {
  test("Keep running sends nothing; Abort run sends one abort", async () => {
    saveDemoKey(KEY);
    server.use(http.post("*/api/demo/runs/current/abort", () => HttpResponse.json(demoStatusFixture({ phase: "observing" }), { status: 202 })));
    const { onStatus } = renderCard({ status: demoStatusFixture({ phase: "observing" }) });
    fireEvent.click(button("Abort"));
    const dialog = screen.getByRole("dialog", { name: "Abort this run?" });
    expect(within(dialog).getByText("The load stops, the fault is removed and the cluster resets. This takes about 2 minutes.")).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole("button", { name: "Keep running" }));
    expect(requestLog.filter(POSTS)).toEqual([]);
    fireEvent.click(button("Abort"));
    fireEvent.click(within(screen.getByRole("dialog", { name: "Abort this run?" })).getByRole("button", { name: "Abort run" }));
    await waitFor(() => expect(onStatus).toHaveBeenCalled());
    expect(requestLog.filter(POSTS)).toEqual(["POST /api/demo/runs/current/abort"]);
  });
});

describe("scenario and arm", () => {
  test("from Start until idle they are disabled and show X1's run", () => {
    saveDemoKey(KEY);
    renderCard({ status: demoStatusFixture({ phase: "observing", arm: "reactive", scenario: "slow-recovers" }) });
    expect(screen.getByRole("radio", { name: "Reactive" })).toBeChecked();
    expect(screen.getByRole("radio", { name: "Slow, then recovers" })).toBeChecked();
    expect(screen.getByRole("radio", { name: "Proactive (threshold 0.25)" })).toBeDisabled();
    expect(screen.getByText("The primary slows down for 120 s and recovers by itself. A failover here is a false failover.")).toBeInTheDocument();
  });

  test("the arm control has three options, recommend with its helper only while it is shown", () => {
    saveDemoKey(KEY);
    renderCard();
    expect(screen.getAllByRole("radio", { name: /Reactive|Proactive|Recommend/ }).map((radio) => radio.getAttribute("value"))).toEqual([
      "reactive",
      "proactive",
      "recommend",
    ]);
    expect(screen.queryByText(RECOMMEND_HELP)).toBeNull();
    fireEvent.click(screen.getByRole("radio", { name: "Recommend (threshold 0.25)" }));
    expect(screen.getByText(RECOMMEND_HELP)).toBeInTheDocument();
  });

  test("Start sends arm recommend", async () => {
    saveDemoKey(KEY);
    let body: unknown = null;
    server.use(
      http.post("*/api/demo/runs", async ({ request }) => {
        body = await request.json();
        return HttpResponse.json(demoStatusFixture({ phase: "preparing" }), { status: 202 });
      }),
    );
    const { onStatus } = renderCard();
    fireEvent.click(screen.getByRole("radio", { name: "Recommend (threshold 0.25)" }));
    fireEvent.click(button("Start"));
    await waitFor(() => expect(onStatus).toHaveBeenCalled());
    expect(body).toEqual({ arm: "recommend", scenario: "slow-then-crash" });
  });

  test("while a recommend run is held, the disabled control shows Recommend selected, with its helper", () => {
    saveDemoKey(KEY);
    renderCard({ status: demoStatusFixture({ phase: "warming_up", arm: "recommend", scenario: "slow-then-crash" }) });
    const recommend = screen.getByRole("radio", { name: "Recommend (threshold 0.25)" });
    expect(recommend).toBeChecked();
    expect(recommend).toBeDisabled();
    expect(screen.getByText(RECOMMEND_HELP)).toBeInTheDocument();
  });

  test("lost contact at idle: the settings and Start stay disabled", () => {
    saveDemoKey(KEY);
    renderCard({ connection: "lost" });
    expect(screen.getByRole("radio", { name: "Reactive" })).toBeDisabled();
    expect(button("Start")).toBeDisabled();
  });

  test("an evaluation run disables Start with its line", () => {
    saveDemoKey(KEY);
    run.running = true;
    renderCard();
    expect(button("Start")).toBeDisabled();
    expect(screen.getAllByText("An evaluation run is in progress.").length).toBeGreaterThanOrEqual(1);
  });

  test("before L1 answers, Check key sends nothing and says why", () => {
    run.known = false;
    renderCard();
    fireEvent.change(screen.getByLabelText("Demo key"), { target: { value: KEY } });
    expect(button("Check key")).toBeDisabled();
    fireEvent.submit(screen.getByLabelText("Demo key").closest("form") as HTMLFormElement);
    expect(requestLog).toEqual([]);
    expect(screen.getAllByText("Checking for an experiment run.").length).toBeGreaterThanOrEqual(1);
  });
});

describe("the fault lines", () => {
  test("the countdown shows under Inject fault while fault_armed", () => {
    saveDemoKey(KEY);
    const deadline = Date.parse("2026-12-08T10:03:00.000Z");
    renderCard({ status: demoStatusFixture({ phase: "fault_armed", fault_enabled: true, fault_deadline: "2026-12-08T10:03:00.000Z" }), nowMs: deadline - 30_000 });
    expect(screen.getByText(/or the run stops by itself \(30 s left\)/)).toBeInTheDocument();
  });

  test("between the press and the injection, Inject fault shows the fault is being applied", () => {
    saveDemoKey(KEY);
    renderCard({ status: demoStatusFixture({ phase: "fault_armed", milestones: [milestoneFixture("fault_pressed", "2026-12-08T10:02:00.000Z")] }) });
    expect(screen.getByText("Applying the fault. It reaches the primary in a few seconds.")).toBeInTheDocument();
    expect(button("Inject fault")).toHaveAttribute("aria-busy", "true");
  });
});
