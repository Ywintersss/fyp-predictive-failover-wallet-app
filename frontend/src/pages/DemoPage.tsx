import { useQueryClient } from "@tanstack/react-query";
import { useId, useState } from "react";
import { Card } from "../components/data/Card";
import { ghostId, RecentRequestsTable } from "../components/demo";
import { InlineAlert } from "../components/feedback/InlineAlert";
import { PageHeader } from "../components/layout/PageHeader";
import { DEMO_ACCOUNTS } from "../demo/accounts";
import { ControlsCard } from "../demo/ControlsCard";
import { DEFAULT_CHOICE, shownChoice, type RunChoice } from "../demo/controls";
import { LaneCard } from "../demo/LaneCard";
import { LiveChartCard } from "../demo/LiveChartCard";
import { PhaseCard } from "../demo/PhaseCard";
import { demoQueryKeys } from "../demo/polls";
import { RecommendationCard } from "../demo/RecommendationCard";
import { ReportCard } from "../demo/ReportCard";
import { otherArm, recordedArm } from "../demo/report";
import type { DemoReport, DemoStatus } from "../demo/types";
import { useDemoStatus, useLiveFeed } from "../demo/useDemoQuery";
import { useGhostRun } from "../demo/useGhostRun";
import { useNow } from "../demo/useNow";

/**
 * The report's two evaluation columns: this arm's recorded run and the other arm's (X7). A
 * recommend report has one: the reactive run of its scenario (D610); no recommend file exists.
 */
const ReportWithGhosts = ({ report }: { report: DemoReport }) => {
  const same = useGhostRun(ghostId(report.scenario, recordedArm(report.arm))).ghost;
  const other = useGhostRun(ghostId(report.scenario, otherArm(report.arm))).ghost;
  return <ReportCard report={report} ghosts={{ same, other: report.arm === "recommend" ? null : other }} />;
};

/** SCREENS 4.10: run a failover live and compare it with the recorded evaluation run. */
export const DemoPage = () => {
  const queryClient = useQueryClient();
  const { status, connection } = useDemoStatus();
  const held = useLiveFeed(status);
  const [choice, setChoice] = useState<RunChoice>(DEFAULT_CHOICE);
  const shown = shownChoice(status, connection, choice);
  const nowMs = useNow();
  const recentId = useId();
  const injectedAt = status?.milestones.find((milestone) => milestone.kind === "fault_injected")?.at ?? null;
  const milestones = status?.milestones ?? [];
  // Held seconds and samples belong to X1's run only: in preparing (run_id null) the last run's
  // data would sit against the new run's milestones, so the chart and table start empty.
  const current = held.runId !== null && status?.run_id === held.runId;

  // D377: a 202 DemoStatus shows at once; the next X1 poll replaces it.
  const showStatus = (next: DemoStatus) => queryClient.setQueryData(demoQueryKeys.status(), next);

  return (
    <div className="mx-auto flex max-w-table flex-col gap-lg">
      <PageHeader title="Demo console" description="Run a failover live and compare it with the recorded evaluation run." />
      {connection === "lost" ? <InlineAlert variant="warning" title="Lost contact with the control API. Showing the last state received." /> : null}
      <ControlsCard status={status} connection={connection} choice={choice} onChoice={setChoice} onStatus={showStatus} nowMs={nowMs} />
      <PhaseCard status={status} connection={connection} nowMs={nowMs} />
      <RecommendationCard status={status} onStatus={showStatus} nowMs={nowMs} />
      <LiveChartCard shown={shown} seconds={current ? held.seconds : []} milestones={milestones} phase={status?.phase ?? null} />
      <LaneCard accounts={DEMO_ACCOUNTS} injectedAt={injectedAt} />
      {status?.report ? <ReportWithGhosts report={status.report} /> : null}
      <Card aria-labelledby={recentId} className="flex flex-col gap-md">
        <h2 id={recentId} className="text-label-lg text-fg">
          Recent requests
        </h2>
        <RecentRequestsTable samples={current ? held.samples : []} milestones={milestones} />
      </Card>
    </div>
  );
};
