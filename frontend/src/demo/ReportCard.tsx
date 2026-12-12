import { useId } from "react";
import { Card } from "../components/data/Card";
import { DataTable, type Column } from "../components/data/DataTable";
import { IdText } from "../components/data/IdText";
import { RunOutcomeChip } from "../components/demo";
import { ARM_LABEL, liveCells, otherArm, packValue, recordedArm, recordedValue, REPORT_ROWS, SCENARIO_LABEL, unmatchedFigures, formatFigure, type ReportRowKey } from "./report";
import { recommendationReportCells } from "./recommendation";
import type { DemoReport, GhostRun } from "./types";

export type ReportGhosts = { same: GhostRun | null; other: GhostRun | null };
export type ReportCardProps = { report: DemoReport; ghosts: ReportGhosts };

/** The table's rows: SCREENS 4.10 item 6's, plus the recommend arm's two (4.10.x item 5). */
type Row = { key: ReportRowKey; label: string } | { key: "recommendation" | "raised"; label: string; value: string };

const ARM_LINE: Record<DemoReport["arm"], string> = {
  proactive: "Proactive, threshold 0.25",
  reactive: "Reactive, control plane logging only",
  recommend: "Recommend, threshold 0.25, switchover on approval",
};

/** One evaluation cell: the pack figure, then the recorded run's own value, or "Not recorded". */
const EvaluationCell = ({ ghost, row }: { ghost: GhostRun | null; row: ReportRowKey }) => {
  const pack = ghost ? packValue(ghost, row) : null;
  const recorded = ghost ? recordedValue(ghost, row) : null;
  if (pack === null && recorded === null) return <span className="text-fg-muted">Not recorded</span>;
  return (
    <div className="flex flex-col">
      <span>{pack ?? "Not recorded"}</span>
      {recorded ? <span className="text-body-sm text-fg-muted">{recorded}</span> : null}
    </div>
  );
};

/**
 * SCREENS 4.10 item 6: this run's live estimate beside both arms' evaluation figures. A recommend
 * run has two columns, the live estimate and the reactive evaluation in ghosts.same (D610,
 * R2 ruling 3), and two more rows after "Promoted member" with an empty evaluation cell.
 */
export const ReportCard = ({ report, ghosts }: ReportCardProps) => {
  const titleId = useId();
  const packId = useId();
  const live = liveCells(report);
  const other = otherArm(report.arm);
  const recommend = report.arm === "recommend";
  const extra = unmatchedFigures(recommend ? [ghosts.same] : [ghosts.same, ghosts.other]);

  const rows: Row[] = [...REPORT_ROWS];
  if (recommend) {
    const cells = recommendationReportCells(report);
    rows.push({ key: "recommendation", label: "Recommendation", value: cells.recommendation });
    if (cells.raised !== null) rows.push({ key: "raised", label: "Raised", value: cells.raised });
  }
  const evaluation = (ghost: GhostRun | null) => (row: Row) => ("value" in row ? null : <EvaluationCell ghost={ghost} row={row.key} />);

  const columns: Column<Row>[] = [
    { key: "figure", header: "Figure", cell: (row) => row.label },
    // DESIGN 10.8: the live column is labelled "live estimate" in its header, never only by position.
    { key: "live", header: "This run (live estimate)", cell: (row) => <span className="tabular-nums">{"value" in row ? row.value : live[row.key]}</span> },
    { key: "same", header: `${ARM_LABEL[recordedArm(report.arm)]}, evaluation`, cell: evaluation(ghosts.same) },
    ...(recommend ? [] : [{ key: "other", header: `${ARM_LABEL[other]}, evaluation`, cell: evaluation(ghosts.other) }]),
  ];

  return (
    <Card aria-labelledby={titleId} className="flex flex-col gap-md">
      <h2 id={titleId} className="text-label-lg text-fg">
        Report
      </h2>
      <div className="flex flex-wrap items-center gap-sm text-body-md">
        <span>{SCENARIO_LABEL[report.scenario]}</span>
        <span>{ARM_LINE[report.arm]}</span>
        <RunOutcomeChip outcome={report.outcome} />
        <IdText id={report.run_id} name="Run ID" />
      </div>
      <DataTable caption="Run report" columns={columns} rows={rows} rowKey={(row) => row.key} state="ready" emptyMessage="No report." />
      {extra.length > 0 ? (
        <div className="flex flex-col gap-xs">
          <h3 id={packId} className="text-label-md text-fg">
            Results pack
          </h3>
          <ul aria-labelledby={packId} className="flex flex-col gap-xs text-body-sm">
            {extra.map(({ arm, figure }) => (
              <li key={`${arm}-${figure.label}`}>
                {ARM_LABEL[arm]}, {figure.label}: <span className="tabular-nums">{formatFigure(figure)}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      <p className="text-body-sm text-fg-muted">
        Live estimates come from the Load Generator's records during the run. The evaluation figures come from the full analysis and are the ones the report uses.
      </p>
    </Card>
  );
};
