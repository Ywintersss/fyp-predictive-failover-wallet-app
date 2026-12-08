import { useQueryClient } from "@tanstack/react-query";
import { useFreezeReason, useRunStatus } from "../app/runStatus";
import { InlineAlert } from "../components/feedback/InlineAlert";
import { PageHeader } from "../components/layout/PageHeader";
import { ControlsCard } from "../demo/ControlsCard";
import { REASON } from "../demo/controls";
import { LaneCard, type LaneAccount } from "../demo/LaneCard";
import { PhaseCard } from "../demo/PhaseCard";
import { demoQueryKeys, useDemoStatus, useLiveFeed } from "../demo/polls";
import { ReportCard } from "../demo/ReportCard";
import type { DemoStatus } from "../demo/types";
import { useNow } from "../demo/useNow";

/**
 * The seed accounts 998, 999 and 1000 (D374). Empty until B1's demo/accounts.ts is on this
 * branch (ruling B); the lane is shown once there are accounts to send between.
 */
const LANE_ACCOUNTS: readonly LaneAccount[] = [];

/** SCREENS 4.10: run a failover live and compare it with the recorded evaluation run. */
export const DemoPage = () => {
  const queryClient = useQueryClient();
  const { status, connection } = useDemoStatus();
  // Held for the live chart and recent requests (items 4 and 7), which arrive with B3.
  useLiveFeed(status);
  const { running } = useRunStatus();
  const freezeReason = useFreezeReason();
  // X3 to X6 stop during the read freeze; an evaluation run says so in SCREENS 4.10's words.
  const frozenReason = running ? REASON.evaluation : freezeReason;
  const nowMs = useNow();
  const injectedAt = status?.milestones.find((milestone) => milestone.kind === "fault_injected")?.at ?? null;

  // D377: a 202 DemoStatus shows at once; the next X1 poll replaces it.
  const showStatus = (next: DemoStatus) => queryClient.setQueryData(demoQueryKeys.status(), next);

  return (
    <div className="mx-auto flex max-w-table flex-col gap-lg">
      <PageHeader title="Demo console" description="Run a failover live and compare it with the recorded evaluation run." />
      {connection === "lost" ? <InlineAlert variant="warning" title="Lost contact with the control API. Showing the last state received." /> : null}
      <ControlsCard status={status} connection={connection} frozenReason={frozenReason} onStatus={showStatus} nowMs={nowMs} />
      <PhaseCard status={status} connection={connection} nowMs={nowMs} />
      {LANE_ACCOUNTS.length >= 2 ? <LaneCard accounts={LANE_ACCOUNTS} injectedAt={injectedAt} /> : null}
      {status?.report ? <ReportCard report={status.report} ghosts={{ same: null, other: null }} /> : null}
    </div>
  );
};
