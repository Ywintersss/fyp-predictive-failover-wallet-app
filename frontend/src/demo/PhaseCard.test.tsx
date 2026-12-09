import { render, screen, within } from "@testing-library/react";
import { describe, expect, test } from "vitest";
import { PhaseCard, type PhaseCardProps } from "./PhaseCard";
import { demoStatusFixture, milestoneFixture } from "./testFixtures";

const renderCard = (props: Partial<PhaseCardProps>) =>
  render(<PhaseCard status={demoStatusFixture()} connection="ok" nowMs={Date.parse("2026-12-08T10:01:42.000Z")} {...props} />);

/** B3's chips are the Status badge markup: a full-radius badge with an icon (DESIGN 10.8). */
const isChip = (element: HTMLElement) => element.classList.contains("rounded-full") && element.querySelector("svg") !== null;

const steps = () => within(screen.getByRole("list", { name: "Run phases" })).getAllByRole("listitem");

describe("the phase step list (SCREENS 4.10 item 3, DESIGN 10.8)", () => {
  test("connecting: skeleton steps and the connecting line", () => {
    renderCard({ status: null, connection: "connecting" });
    expect(screen.getByText("Connecting to the control API")).toBeInTheDocument();
    expect(screen.queryByRole("list", { name: "Run phases" })).toBeNull();
  });

  test("the current step is marked, with Done before it, Next after it and its elapsed time", () => {
    renderCard({ status: demoStatusFixture({ phase: "fault_armed", phase_since: "2026-12-08T10:00:00.000Z" }) });
    const items = steps();
    expect(items).toHaveLength(6);
    expect(items[2]).toHaveAttribute("aria-current", "step");
    expect(within(items[2] as HTMLElement).getByText("Now")).toBeInTheDocument();
    expect(within(items[2] as HTMLElement).getByText("1:42")).toBeInTheDocument();
    expect(within(items[2] as HTMLElement).getByText("Press Inject fault")).toBeInTheDocument();
    expect(within(items[0] as HTMLElement).getByText("Done")).toBeInTheDocument();
    expect(within(items[5] as HTMLElement).getByText("Next")).toBeInTheDocument();
    expect(items.filter((item) => item.getAttribute("aria-current") === "step")).toHaveLength(1);
  });

  test("idle with no earlier run: no step current, and No run in progress", () => {
    renderCard({});
    expect(steps().some((item) => item.hasAttribute("aria-current"))).toBe(false);
    expect(screen.getByText("No run in progress")).toBeInTheDocument();
  });

  test.each([
    ["aborted", "Aborted"],
    ["gate_failed", "Gate failed"],
    ["error", "Error"],
  ] as const)("idle after a run that ended %s: the end reason chip and X1's message", (reason, label) => {
    renderCard({ status: demoStatusFixture({ end_reason: reason, message: "Inject fault not pressed within 180 s" }) });
    expect(isChip(screen.getByText(label))).toBe(true);
    expect(screen.getByText("Inject fault not pressed within 180 s")).toBeInTheDocument();
  });

  test("idle after a completed run: the end reason chip, and no X1 message (D605)", () => {
    // After a completed run X1's message is the reset's last phase line, not about the run.
    const message = "killed member back, switchback to patroni-0, 60 s of quiet";
    renderCard({ status: demoStatusFixture({ end_reason: "completed", message }) });
    expect(isChip(screen.getByText("Completed"))).toBe(true);
    expect(screen.queryByText(message)).toBeNull();
  });

  test.each([
    ["idle", "No run"],
    ["observing", "Fault on"],
    ["blocked", "Blocked"],
  ] as const)("the card title carries the phase chip: %s is %s", (phase, word) => {
    renderCard({ status: demoStatusFixture({ phase }) });
    const heading = screen.getByRole("heading", { name: /Run phases/ });
    const chip = within(heading.parentElement as HTMLElement).getByText(word);
    expect(isChip(chip)).toBe(true);
  });

  test("blocked: the danger alert with X1's message in place of the list", () => {
    renderCard({ status: demoStatusFixture({ phase: "blocked", message: "Startup check in progress" }) });
    expect(screen.queryByRole("list", { name: "Run phases" })).toBeNull();
    expect(screen.getByText("The cluster needs manual recovery before the next run.")).toBeInTheDocument();
    expect(screen.getByText("Startup check in progress")).toBeInTheDocument();
    expect(screen.getByText("The console checks again every 30 s.")).toBeInTheDocument();
  });

  test("a polite live region announces the phase", () => {
    renderCard({ status: demoStatusFixture({ phase: "observing" }) });
    const region = screen.getByText("Phase: Fault on");
    expect(region).toHaveAttribute("aria-live", "polite");
  });

  test("lost contact keeps the last phase, never idle", () => {
    renderCard({ status: demoStatusFixture({ phase: "observing" }), connection: "lost" });
    expect(steps()[3]).toHaveAttribute("aria-current", "step");
    expect(screen.queryByText("No run in progress")).toBeNull();
  });
});

describe("the milestone list", () => {
  test("sorted by time with long labels and seconds from injection", () => {
    renderCard({
      status: demoStatusFixture({
        phase: "reporting",
        milestones: [
          milestoneFixture("fault_injected", "2026-12-08T10:01:00.000Z", 0),
          milestoneFixture("load_started", "2026-12-08T10:00:00.000Z", -60),
          milestoneFixture("act", "2026-12-08T10:01:12.400Z", 12.4),
        ],
      }),
    });
    const rows = within(screen.getByRole("list", { name: "Milestones" })).getAllByRole("listitem");
    expect(rows.map((row) => row.textContent)).toEqual([
      expect.stringContaining("Load started"),
      expect.stringContaining("Fault reached the primary"),
      expect.stringContaining("Control plane acted"),
    ]);
    expect(within(rows[0] as HTMLElement).getByText("-60.0 s")).toBeInTheDocument();
    expect(within(rows[2] as HTMLElement).getByText("+12.4 s")).toBeInTheDocument();
    expect((rows[0] as HTMLElement).querySelector("time")).toHaveAttribute("datetime", "2026-12-08T10:00:00.000Z");
  });

  test("numbered 1, 2, 3 by position in X1's milestones sorted by at, as the chart's dots are", () => {
    const first = [
      milestoneFixture("load_started", "2026-12-08T10:00:00.000Z", -60),
      milestoneFixture("fault_injected", "2026-12-08T10:01:00.000Z", 0),
      milestoneFixture("promotion", "2026-12-08T10:01:20.000Z", 20),
      milestoneFixture("first_ack_after_promotion", "2026-12-08T10:01:22.000Z", 22),
    ];
    const numbered = () =>
      within(screen.getByRole("list", { name: "Milestones" }))
        .getAllByRole("listitem")
        .map((row) => [within(row).getByTestId("milestone-number").textContent, row.textContent]);
    const view = renderCard({ status: demoStatusFixture({ phase: "observing", milestones: first }) });
    expect(numbered()).toEqual([
      ["1", expect.stringContaining("Load started")],
      ["2", expect.stringContaining("Fault reached the primary")],
      ["3", expect.stringContaining("New primary promoted")],
      ["4", expect.stringContaining("First transfer after promotion")],
    ]);
    // A second promotion arrives last but happened earlier: it takes 3 and the rest move down.
    const second = [...first, milestoneFixture("promotion", "2026-12-08T10:01:19.500Z", 19.5)];
    view.rerender(<PhaseCard status={demoStatusFixture({ phase: "observing", milestones: second })} connection="ok" nowMs={Date.now()} />);
    expect(numbered()).toEqual([
      ["1", expect.stringContaining("Load started")],
      ["2", expect.stringContaining("Fault reached the primary")],
      ["3", expect.stringContaining("+19.5 s")],
      ["4", expect.stringContaining("+20.0 s")],
      ["5", expect.stringContaining("First transfer after promotion")],
    ]);
  });

  test("before the injection the seconds are blank", () => {
    renderCard({ status: demoStatusFixture({ phase: "warming_up", milestones: [milestoneFixture("load_started", "2026-12-08T10:00:00.000Z", null)] }) });
    const row = within(screen.getByRole("list", { name: "Milestones" })).getByRole("listitem");
    expect(row.textContent).not.toMatch(/ s$/);
  });
});
