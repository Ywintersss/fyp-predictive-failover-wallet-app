import { render, screen, within } from "@testing-library/react";
import { describe, expect, test } from "vitest";
import { ToastProvider } from "../components/feedback/Toast";
import { loadGhost } from "../components/demo/testGhosts";
import { FIGURE_ROW, formatFigure, liveCells, packValue, recordedValue, secondsBetween, unmatchedFigures } from "./report";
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

  test("a label the table does not know lands in the Results pack list, never dropped", () => {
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

describe("the label-to-row table against C1's four ghost files", () => {
  const crashReactive = loadGhost("slow-then-crash-reactive");
  const crashProactive = loadGhost("slow-then-crash-proactive");
  const recoversReactive = loadGhost("slow-recovers-reactive");
  const recoversProactive = loadGhost("slow-recovers-proactive");
  const all = [crashReactive, crashProactive, recoversReactive, recoversProactive];

  test("every label in the table exists in a ghost file, so no entry is stale", () => {
    const labels = new Set(all.flatMap((g) => [...g.pack_figures, ...g.run_figures].map((figure) => figure.label)));
    expect(Object.keys(FIGURE_ROW).filter((label) => !labels.has(label))).toEqual([]);
  });

  test("slow then crash: MTTR means fill Time to recovery; each run's own MTTR and window count sit under them", () => {
    expect(packValue(crashReactive, "time_to_recovery")).toBe("19.460 s, mean, n 5");
    expect(recordedValue(crashReactive, "time_to_recovery")).toBe("Recorded run 038d: 19.277 s");
    expect(packValue(crashProactive, "time_to_recovery")).toBe("2.760 s, mean, n 3");
    expect(recordedValue(crashProactive, "time_to_recovery")).toBe("Recorded run a87c: 3.085 s");
    expect(recordedValue(crashReactive, "failed_transfers")).toBe("Recorded run 038d: 781 transfers");
    expect(recordedValue(crashProactive, "failed_transfers")).toBe("Recorded run a87c: 124 transfers");
  });

  test("single-run failed-transfer figures from several runs stay in the Results pack list", () => {
    expect(packValue(crashReactive, "failed_transfers")).toBeNull();
    expect(packValue(crashProactive, "failed_transfers")).toBeNull();
    expect(unmatchedFigures([crashProactive, crashReactive]).map(({ arm, figure }) => `${arm}: ${figure.label}`)).toEqual([
      "proactive: Failed transfers, value 1 of 3",
      "proactive: Failed transfers, value 2 of 3",
      "proactive: Failed transfers, value 3 of 3",
      "proactive: Crossed 0.25: 5 of 5 slow-then-crash references",
      "proactive: TP rate at 0.25, 5 of 10 failing references (5 slow-then-crash, 5 crash)",
      "reactive: Failed transfers, lowest of 5 runs",
      "reactive: Failed transfers, highest of 5 runs",
    ]);
  });

  test("slow, then recovers: the one pack figure per arm fills Failed transfers", () => {
    expect(packValue(recoversReactive, "failed_transfers")).toBe("0 transfers, count, n 5");
    expect(recordedValue(recoversReactive, "failed_transfers")).toBe("Recorded run ee8a: 0 transfers");
    expect(packValue(recoversProactive, "failed_transfers")).toBe("107 transfers, single run, n 1");
    expect(recordedValue(recoversProactive, "time_to_recovery")).toBe("Recorded run 90b8: 3.047 s");
    expect(unmatchedFigures([recoversProactive]).map(({ figure }) => figure.label)).toEqual([
      "Disruption, run 90b8",
      "Crossed 0.25: 5 of 5 slow-recovers references",
      "FP rate at 0.25, 10 of 10 surviving references (5 slow-recovers, 5 blip)",
    ]);
  });
});


describe("a recommend run (SCREENS 4.10.x items 4 and 5, R2 rulings 3 to 5)", () => {
  const injected = "2026-12-08T10:02:00.000Z";
  const approved = {
    raised_at: "2026-12-08T10:02:16.240Z",
    offered_at: "2026-12-08T10:02:17.000Z",
    score: 0.2731,
    theta: 0.25,
    deadline: "2026-12-08T10:02:32.000Z",
    state: "approved" as const,
    decided_at: "2026-12-08T10:02:21.360Z",
    switchover: "ok" as const,
  };
  const recommendReport = (recommendation: typeof approved | null = approved) => reportFixture({ arm: "recommend", injected_at: injected, recommendation });

  test("header names the arm, its threshold and the approval", () => {
    renderReport(recommendReport());
    expect(screen.getByText("Recommend, threshold 0.25, switchover on approval")).toBeInTheDocument();
  });

  test("two columns: this run and the reactive evaluation, with the reactive pack figures", () => {
    renderReport(recommendReport(), { same: ghost(), other: null });
    expect(screen.getAllByRole("columnheader").map((header) => header.textContent)).toEqual(["Figure", "This run (live estimate)", "Reactive, evaluation"]);
    expect(within(rowOf("First failed transfer (seconds from injection)")).getByText("Recorded run 038d: 44.250 s")).toBeInTheDocument();
    const pack = screen.getByRole("list", { name: "Results pack" });
    expect(within(pack).getByText(/MTTR, slow then crash, reactive/)).toHaveTextContent("Reactive, MTTR, slow then crash, reactive: 19.460 s, mean, n 5");
  });

  test("Recommendation and Raised rows after Promoted member, with an empty evaluation cell", () => {
    renderReport(recommendReport(), { same: ghost(), other: null });
    const labels = screen.getAllByRole("row").slice(1).map((row) => within(row).getAllByRole("cell")[0]?.textContent);
    expect(labels.slice(-3)).toEqual(["Promoted member", "Recommendation", "Raised"]);
    const cells = within(rowOf("Recommendation")).getAllByRole("cell").map((cell) => cell.textContent);
    expect(cells).toEqual(["Recommendation", "Approved after 4.4 s; switchover done", ""]);
    expect(within(rowOf("Raised")).getAllByRole("cell").map((cell) => cell.textContent)).toEqual(["Raised", "16.2 s after the fault", ""]);
  });

  test("no recommendation: None, and no Raised row", () => {
    renderReport(recommendReport(null), { same: ghost(), other: null });
    expect(within(rowOf("Recommendation")).getAllByRole("cell")[1]).toHaveTextContent("None (the score stayed below 0.25)");
    expect(screen.queryByRole("cell", { name: "Raised" })).toBeNull();
  });

  test("reactive and proactive runs have neither row and keep three columns", () => {
    renderReport(reportFixture(), { same: ghost(), other: ghost() });
    expect(screen.queryByRole("cell", { name: "Recommendation" })).toBeNull();
    expect(screen.getAllByRole("columnheader")).toHaveLength(4);
  });
});
