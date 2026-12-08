import { render, screen, within } from "@testing-library/react";
import { expect, test } from "vitest";
import { LiveChart } from "./LiveChart";
import { loadGhost } from "./testGhosts";
import type { LiveSecond, Milestone, MilestoneKind } from "./types";

const LOAD = "2026-12-08T10:00:00.000Z";
const INJ = "2026-12-08T10:01:10.000Z"; // offset -70 s
const ms = (kind: MilestoneKind, at: string): Milestone => ({ kind, at, t_inj_s: null });
const sec = (t_s: number, ok = 30, failed = 0): LiveSecond => ({ t_s, transfers_ok: ok, transfers_failed: failed, reads_ok: 0, reads_failed: 0 });
const range = (from: number, to: number, failedAt: number[] = []): LiveSecond[] =>
  Array.from({ length: to - from + 1 }, (_, i) => sec(from + i, 30, failedAt.includes(from + i) ? 12 : 0));

const ghost = loadGhost("slow-then-crash-reactive");
const svgOf = (container: HTMLElement) => {
  const svg = container.querySelector("svg[role='img']");
  if (svg === null) throw new Error("chart SVG missing");
  return svg;
};

test("only the recorded run: band, recorded series and markers, the 'Start a run' note", () => {
  const { container } = render(<LiveChart seconds={[]} milestones={[]} phase="idle" ghost={ghost} />);
  const svg = svgOf(container);
  expect(screen.getByText("Start a run to see live traffic.")).toBeInTheDocument();
  expect(screen.queryByText(/0 is now/)).toBeNull();
  expect(svg.querySelector("[data-part='window']")).not.toBeNull();
  expect(svg.querySelector("[data-part='now']")).toBeNull();
  // 038d: 21 failed buckets, the first at 47; its first_failed_write marker is dashed and titled.
  const bars = svg.querySelectorAll("[data-series='recorded-failed']");
  expect(bars).toHaveLength(21);
  expect(bars[0]?.getAttribute("data-t")).toBe("47");
  const marker = svg.querySelector("[data-marker='recorded'][data-kind='first_failed_write']");
  expect(marker?.querySelector("title")?.textContent).toContain("+48.7 s");
  expect(marker?.querySelector("line")?.getAttribute("stroke-dasharray")).toBe("4 3");
  expect(svg.querySelectorAll("[data-series='live-failed']")).toHaveLength(0);
  expect(svg.querySelectorAll("[data-marker='live']")).toHaveLength(0);
  // No live seconds, so no "Last 10 s" sentence.
  expect(screen.queryByText(/^Last 10 s/)).toBeNull();
});

test("the y axis follows the data: 038d peaks at 91, so the top tick is 100", () => {
  const { container } = render(<LiveChart seconds={[]} milestones={[]} phase="idle" ghost={ghost} />);
  const labels = [...svgOf(container).querySelectorAll("[data-part='axes'] text")].map((t) => t.textContent);
  expect(labels).toContain("100");
  expect(labels).not.toContain("110");
});

test("a live run before the injection: 0 is now, no band, a Now line, no live markers", () => {
  const { container } = render(
    <LiveChart seconds={range(0, 20, [20])} milestones={[ms("load_started", LOAD), ms("fault_ready", LOAD)]} phase="fault_armed" ghost={ghost} />,
  );
  const svg = svgOf(container);
  expect(screen.getByText("0 is now until the fault reaches the primary.")).toBeInTheDocument();
  expect(screen.queryByText("Start a run to see live traffic.")).toBeNull();
  expect(svg.querySelector("[data-part='window']")).toBeNull();
  expect(svg.querySelector("[data-part='now']")).not.toBeNull();
  expect(svg.querySelectorAll("[data-marker='live']")).toHaveLength(0);
  // The newest second (t_s 20, 12 failed) sits at 0.
  expect(svg.querySelector("[data-series='live-failed']")?.getAttribute("data-t")).toBe("0");
  expect(screen.getByText(/^Last 10 s: this run 300 ok, 12 failed\. Recorded run at the same point: \d+ ok, 0 failed\.$/)).toBeInTheDocument();
});

test("a live run after the injection: placed by the offset, band, live markers solid, clipped at the window", () => {
  const milestones = [ms("load_started", LOAD), ms("fault_injected", INJ), ms("promotion", "2026-12-08T10:01:30.000Z")];
  // t_s 120 is +50 s; t_s 160 is +90 s, past the window, and must not be drawn.
  const { container } = render(<LiveChart seconds={range(0, 160, [120, 160])} milestones={milestones} phase="observing" ghost={ghost} />);
  const svg = svgOf(container);
  expect(screen.queryByText(/0 is now/)).toBeNull();
  expect(svg.querySelector("[data-part='window']")).not.toBeNull();
  const liveBars = [...svg.querySelectorAll("[data-series='live-failed']")].map((b) => b.getAttribute("data-t"));
  expect(liveBars).toEqual(["50"]);
  const promoted = svg.querySelector("[data-marker='live'][data-kind='promotion']");
  expect(promoted?.querySelector("title")?.textContent).toContain("This run: Promoted, +20.0 s");
  expect(promoted?.querySelector("line")?.hasAttribute("stroke-dasharray")).toBe(false);
  // load_started is at -70 s, off the axis: not drawn.
  expect(svg.querySelector("[data-marker='live'][data-kind='load_started']")).toBeNull();
  expect(svg.querySelector("[data-part='now']")).not.toBeNull();
});

test("the null ghost: legend and sentence say the recorded run is loading", () => {
  const { container } = render(<LiveChart seconds={range(0, 5)} milestones={[ms("load_started", LOAD)]} phase="warming_up" ghost={null} />);
  expect(screen.getByText("Recorded run (loading), ok")).toBeInTheDocument();
  expect(screen.getByText(/Recorded run at the same point: still loading\./)).toBeInTheDocument();
  expect(svgOf(container).querySelector("[data-series='recorded']")).toBeNull();
});

test("aria-label names both runs and the phase; phase null says it is not known and draws no Now", () => {
  const { container, rerender } = render(<LiveChart seconds={range(0, 5)} milestones={[ms("load_started", LOAD)]} phase="observing" ghost={ghost} />);
  const label = svgOf(container).getAttribute("aria-label") ?? "";
  expect(label).toContain("this run (live estimate)");
  expect(label).toContain("recorded run r-20261201T153113Z-038d");
  expect(label).toContain("phase Fault on");
  rerender(<LiveChart seconds={range(0, 5)} milestones={[ms("load_started", LOAD)]} phase={null} ghost={ghost} />);
  expect(svgOf(container).getAttribute("aria-label")).toContain("phase not known yet");
  expect(svgOf(container).querySelector("[data-part='now']")).toBeNull();
});

test("legend words name this run as a live estimate and the recorded run by its ID", () => {
  render(<LiveChart seconds={[]} milestones={[]} phase="idle" ghost={ghost} />);
  for (const word of [
    "This run (live estimate), ok",
    "This run (live estimate), failed",
    "Recorded run r-20261201T153113Z-038d, ok",
    "Recorded run r-20261201T153113Z-038d, failed",
  ]) {
    expect(screen.getByText(word)).toBeInTheDocument();
  }
});

test("Show the numbers holds one row per second", () => {
  const { container } = render(<LiveChart seconds={[]} milestones={[]} phase={null} ghost={ghost} />);
  const details = container.querySelector("details");
  expect(details).not.toBeNull();
  expect(within(details as HTMLElement).getByText("Show the numbers")).toBeInTheDocument();
  expect(within(details as HTMLElement).getAllByRole("row")).toHaveLength(152); // header plus 151
});

test("no hex colours and no var(--vl-...) in the rendered markup", () => {
  const milestones = [ms("load_started", LOAD), ms("fault_injected", INJ)];
  const { container } = render(<LiveChart seconds={range(0, 150, [100])} milestones={milestones} phase="observing" ghost={ghost} />);
  expect(container.innerHTML).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
  expect(container.innerHTML).not.toContain("var(--vl-");
});

test("crowded markers fall back to numbered dots", () => {
  const at = (s: number) => `2026-12-08T10:01:${String(10 + s).padStart(2, "0")}.000Z`;
  const milestones = [
    ms("load_started", LOAD),
    ms("fault_injected", INJ),
    ms("act", at(0)),
    ms("promotion", at(0)),
    ms("first_failed_write", at(0)),
  ];
  const { container } = render(<LiveChart seconds={[]} milestones={milestones} phase="observing" ghost={null} />);
  // Four live markers at 0: three labels, one numbered dot (load_started is milestone 1).
  const dots = container.querySelectorAll("[data-dot]");
  expect(dots).toHaveLength(1);
  expect(dots[0]?.textContent).toMatch(/^[2-5]$/);
  // No recorded run, so no recorded-markers note.
  expect(screen.queryByText(/^Recorded run markers:/)).toBeNull();
});

test("crowded recorded markers become dots R1, R2 ... by time, listed in a note", () => {
  const crowded = {
    ...ghost,
    milestones: [
      { kind: "act", t_inj_s: 14.3 },
      { kind: "primary_frozen", t_inj_s: 14.3 },
      { kind: "promotion", t_inj_s: 14.3 },
      { kind: "first_failed_write", t_inj_s: 14.3 },
      { kind: "first_ack_after_promotion", t_inj_s: 14.3 },
      { kind: "window_closed", t_inj_s: 83.041 },
    ],
  } satisfies typeof ghost;
  const { container } = render(<LiveChart seconds={[]} milestones={[]} phase="idle" ghost={crowded} />);
  const dots = [...container.querySelectorAll("[data-marker='recorded'] [data-dot]")];
  expect(dots.map((d) => d.textContent)).toEqual(["R1", "R2"]);
  const r1 = container.querySelector("[data-marker='recorded'][data-kind='first_failed_write']");
  expect(r1?.querySelector("title")?.textContent).toBe("Recorded run: First fail, +14.3 s from the fault (R1)");
  expect(screen.getByText("Recorded run markers: R1 First fail +14.3 s, R2 First ack +14.3 s.")).toBeInTheDocument();
});

test("the numbers table's caption and first column switch at the injection", () => {
  const { rerender } = render(<LiveChart seconds={range(0, 5)} milestones={[ms("load_started", LOAD)]} phase="warming_up" ghost={null} />);
  expect(screen.getByText("Transfers per second (0 is now)")).toBeInTheDocument();
  expect(screen.getByRole("columnheader", { name: "Seconds (0 is now)" })).toBeInTheDocument();
  rerender(<LiveChart seconds={range(0, 5)} milestones={[ms("load_started", LOAD), ms("fault_injected", INJ)]} phase="observing" ghost={null} />);
  expect(screen.getByText("Transfers per second, by second from the fault")).toBeInTheDocument();
  expect(screen.getByRole("columnheader", { name: "Seconds from fault" })).toBeInTheDocument();
  expect(screen.queryByText("Transfers per second (0 is now)")).toBeNull();
});

test("an empty numbers table says there is no traffic yet", () => {
  render(<LiveChart seconds={[]} milestones={[]} phase="idle" ghost={null} />);
  expect(screen.getByText("No traffic yet.")).toBeInTheDocument();
});
