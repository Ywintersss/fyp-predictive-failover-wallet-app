import { useId } from "react";
import { Card } from "../components/data/Card";
import { DataTable, type Column } from "../components/data/DataTable";
import { IdText } from "../components/data/IdText";
import { ARM_LABEL, liveCells, otherArm, packValue, recordedValue, REPORT_ROWS, SCENARIO_LABEL, unmatchedFigures, formatFigure, type ReportRowKey } from "./report";
import type { DemoReport, DemoRunOutcome, GhostRun } from "./types";

/** Plain words for now; B3's RunOutcomeChip replaces them once it is on this branch (CC-170). */
const OUTCOME_WORD: Record<DemoRunOutcome, string> = { failover: "Failover", false_failover: "False failover", no_failover: "No failover" };

export type ReportGhosts = { same: GhostRun | null; other: GhostRun | null };
export type ReportCardProps = { report: DemoReport; ghosts: ReportGhosts };

type Row = { key: ReportRowKey; label: string };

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

/** SCREENS 4.10 item 6: this run's live estimate beside both arms' evaluation figures. */
export const ReportCard = ({ report, ghosts }: ReportCardProps) => {
  const titleId = useId();
  const packId = useId();
  const live = liveCells(report);
  const other = otherArm(report.arm);
  const armLine = report.arm === "proactive" ? `${ARM_LABEL.proactive}, threshold 0.25` : `${ARM_LABEL.reactive}, control plane logging only`;
  const extra = unmatchedFigures([ghosts.same, ghosts.other]);

  const columns: Column<Row>[] = [
    { key: "figure", header: "Figure", cell: (row) => row.label },
    // DESIGN 10.8: the live column is labelled "live estimate" in its header, never only by position.
    { key: "live", header: "This run (live estimate)", cell: (row) => <span className="tabular-nums">{live[row.key]}</span> },
    { key: "same", header: `${ARM_LABEL[report.arm]}, evaluation`, cell: (row) => <EvaluationCell ghost={ghosts.same} row={row.key} /> },
    { key: "other", header: `${ARM_LABEL[other]}, evaluation`, cell: (row) => <EvaluationCell ghost={ghosts.other} row={row.key} /> },
  ];

  return (
    <Card aria-labelledby={titleId} className="flex flex-col gap-md">
      <h2 id={titleId} className="text-label-lg text-fg">
        Report
      </h2>
      <div className="flex flex-wrap items-center gap-sm text-body-md">
        <span>{SCENARIO_LABEL[report.scenario]}</span>
        <span>{armLine}</span>
        <span className="text-label-md">{OUTCOME_WORD[report.outcome]}</span>
        <IdText id={report.run_id} name="Run ID" />
      </div>
      <DataTable caption="Run report" columns={columns} rows={[...REPORT_ROWS]} rowKey={(row) => row.key} state="ready" emptyMessage="No report." />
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
