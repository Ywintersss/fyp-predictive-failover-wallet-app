import { render, screen, within } from "@testing-library/react";
import { describe, expect, test } from "vitest";
import { ToastProvider } from "../components/feedback/Toast";
import { formatFigure, liveCells, recordedValue, secondsBetween, unmatchedFigures } from "./report";
import { ReportCard } from "./ReportCard";
import { reportFixture } from "./testFixtures";
import type { GhostRun } from "./types";

const ghost = (overrides: Partial<GhostRun> = {}): GhostRun => ({
  ghost_id: "slow-then-crash-reactive",
  scenario: "slow-then-crash",
  arm: "reactive",
  theta: null,
  params_id: "eks-cal-1",
  aligned_at: "injection",
  source_run_id: "r-20261201T000000Z-038d",
  source_sha256: "0".repeat(64),
  seconds: [],
  milestones: [
    { kind: "first_failed_write", t_inj_s: 44.25 },
    { kind: "first_ack_after_promotion", t_inj_s: 63.527 },
  ],
  pack_figures: [{ label: "MTTR, slow then crash, reactive", stat: "mean", n: 5, value: 19.46, unit: "s", source: "results-pack 3.2" }],
  run_figures: [{ label: "MTTR, slow then crash, reactive", stat: "single_run", n: 1, value: 19.27712, unit: "s", source: "038d" }],
  ...overrides,
});

const renderReport = (report = reportFixture(), ghosts: { same: GhostRun | null; other: GhostRun | null } = { same: null, other: null }) =>
  render(
    <ToastProvider>
      <ReportCard report={report} ghosts={ghosts} />
    </ToastProvider>,
  );

const rowOf = (label: string) => screen.getByRole("cell", { name: label }).closest("tr") as HTMLElement;

describe("live cells", () => {
  test("seconds from injection come from the report's times minus injected_at, exactly", () => {
    expect(secondsBetween("2026-12-08T10:02:00.000Z", "2026-12-08T10:02:44.500Z")).toBe("44.500 s");
    expect(secondsBetween("2026-12-08T10:02:00.000Z", "2026-12-08T10:01:59.250Z")).toBe("-0.750 s");
  });

  test("a failover run's rows", () => {
    expect(liveCells(reportFixture())).toEqual({
      failed_transfers: "12",
      time_to_recovery: "13.750 s",
      first_failed: "44.500 s",
      first_ack: "58.250 s",
      promoted_member: "patroni-1",
    });
  });

  test("D389: null MTTR is No MTTR, with no failover when the outcome says so; null first failure is None", () => {
    const noFailover = liveCells(
      reportFixture({ outcome: "no_failover", mttr_estimate_s: null, first_failed_at: null, first_ack_after_promotion_at: null, promoted_member: null, failed_transfers: 0 }),
    );
    expect(noFailover).toMatchObject({ time_to_recovery: "No MTTR, no failover", first_failed: "None", first_ack: "None", promoted_member: "None" });
    expect(liveCells(reportFixture({ mttr_estimate_s: null })).time_to_recovery).toBe("No MTTR");
  });
});

describe("evaluation cells", () => {
  test("figures carry their statistic and n", () => {
    expect(formatFigure({ label: "x", stat: "mean", n: 5, value: 19.46, unit: "s", source: "" })).toBe("19.460 s, mean, n 5");
    expect(formatFigure({ label: "x", stat: "count", n: 5, value: 12, unit: "transfers", source: "" })).toBe("12 transfers, count, n 5");
    expect(formatFigure({ label: "x", stat: "single_run", n: 1, value: 3.5, unit: "", source: "" })).toBe("3.500, single run, n 1");
  });

  test("the recorded run's own first-failure and first-ack values come from its milestones", () => {
    expect(recordedValue(ghost(), "first_failed")).toBe("Recorded run 038d: 44.250 s");
    expect(recordedValue(ghost(), "first_ack")).toBe("Recorded run 038d: 63.527 s");
    expect(recordedValue(ghost({ milestones: [] }), "first_ack")).toBeNull();
  });

  test("with no label table yet, every pack figure lands in the Results pack list, none dropped", () => {
    expect(unmatchedFigures([ghost(), null])).toEqual([{ arm: "reactive", figure: ghost().pack_figures[0] }]);
  });
});

/** B3's chips are the Status badge markup: a full-radius badge with an icon (DESIGN 10.8). */
const isChip = (element: HTMLElement) => element.classList.contains("rounded-full") && element.querySelector("svg") !== null;

describe("the card", () => {
  test("header: scenario, arm with its threshold, outcome and run ID", () => {
    renderReport();
    expect(screen.getByText("Slow then crash")).toBeInTheDocument();
    expect(screen.getByText("Proactive, threshold 0.25")).toBeInTheDocument();
    expect(isChip(screen.getByText("Failover"))).toBe(true);
    expect(screen.getByTitle("r-20261208T100000Z-ab12")).toBeInTheDocument();
  });

  test("a reactive run says control plane logging only", () => {
    renderReport(reportFixture({ arm: "reactive", theta: null }));
    expect(screen.getByText("Reactive, control plane logging only")).toBeInTheDocument();
  });

  test("three columns named for the live estimate and both arms", () => {
    renderReport();
    const headers = screen.getAllByRole("columnheader").map((cell) => cell.textContent);
    expect(headers).toEqual(["Figure", "This run (live estimate)", "Proactive, evaluation", "Reactive, evaluation"]);
  });

  test("rows; with no ghost, evaluation cells say Not recorded", () => {
    renderReport();
    expect(within(rowOf("Failed transfers in the window")).getByText("12")).toBeInTheDocument();
    expect(within(rowOf("Time to recovery")).getAllByText("Not recorded")).toHaveLength(2);
    expect(within(rowOf("Promoted member")).getByText("patroni-1")).toBeInTheDocument();
  });

  test("with a ghost: its recorded values, and its pack figures under the table", () => {
    renderReport(reportFixture(), { same: null, other: ghost() });
    expect(within(rowOf("First failed transfer (seconds from injection)")).getByText("Recorded run 038d: 44.250 s")).toBeInTheDocument();
    const pack = screen.getByRole("list", { name: "Results pack" });
    expect(within(pack).getByText(/MTTR, slow then crash, reactive/)).toHaveTextContent("19.460 s, mean, n 5");
  });

  test("the note from SCREENS 4.10", () => {
    renderReport();
    expect(
      screen.getByText("Live estimates come from the Load Generator's records during the run. The evaluation figures come from the full analysis and are the ones the report uses."),
    ).toBeInTheDocument();
  });
});
