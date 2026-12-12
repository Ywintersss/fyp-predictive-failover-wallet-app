import { useEffect, useId, useRef, useState } from "react";
import { useApi } from "../app/ApiContext";
import { useFreezeReason, useRunStatus } from "../app/runStatus";
import { Button } from "../components/actions/Button";
import { Card } from "../components/data/Card";
import { RecommendationChip } from "../components/demo";
import { DebugDetails } from "../components/failover/DebugDetails";
import { InlineAlert } from "../components/feedback/InlineAlert";
import type { RequestDebug } from "../lib/api";
import { NO_ANSWER, type DemoAlert } from "./alerts";
import { sendDemoCommand } from "./client";
import { REASON } from "./controls";
import { forgetDemoKey, useDemoKey } from "./keyStore";
import { clockOffsetMs, recommendationView } from "./recommendation";
import type { DemoDecisionRequest, DemoStatus } from "./types";

export type RecommendationCardProps = {
  status: DemoStatus | null;
  /** A 202 DemoStatus, shown at once until the next X1 poll replaces it (D377). */
  onStatus: (status: DemoStatus) => void;
  nowMs: number;
};

const NO_KEY = "Enter the demo key to decide.";

type Failure = { alert: DemoAlert; debug: RequestDebug | null };

/** The server's clock minus the browser's, measured when each X1 status arrives (SCREENS 4.10.x item 2). */
const useClockOffset = (checkedAt: string | null): bigint => {
  const [offset, setOffset] = useState(0n);
  useEffect(() => {
    if (checkedAt === null) return;
    try {
      setOffset(clockOffsetMs(checkedAt, Date.now()));
    } catch (error) {
      console.error("Recommendation: checked_at is not ISO 8601", error);
    }
  }, [checkedAt]);
  return offset;
};

/**
 * SCREENS 4.10.x item 2: the recommend arm's card, between the phase card and the live chart.
 * Critical: X8 is sent exactly once per press and never repeated (SCREENS 1.4 item 5); the read
 * freeze stops it like X4 to X6 (D396); there is no confirm dialog (the addendum says so).
 */
export const RecommendationCard = ({ status, onStatus, nowMs }: RecommendationCardProps) => {
  const api = useApi();
  const { running } = useRunStatus();
  const freezeReason = useFreezeReason();
  const frozenReason = running ? REASON.evaluation : freezeReason;
  const key = useDemoKey();
  const titleId = useId();
  const offset = useClockOffset(status?.checked_at ?? null);
  const [pending, setPending] = useState<DemoDecisionRequest["decision"] | null>(null);
  const [failure, setFailure] = useState<Failure | null>(null);
  // After a 202 the buttons wait for the next poll: X1's checked_at must move past the 202's.
  const [sentAt, setSentAt] = useState<string | null>(null);
  const inFlight = useRef(false);

  const view = recommendationView(status, nowMs, offset);
  if (view === null) return null;

  const decide = async (decision: DemoDecisionRequest["decision"]) => {
    if (inFlight.current || key === null || frozenReason !== null) return;
    inFlight.current = true;
    setPending(decision);
    setFailure(null);
    try {
      const result = await sendDemoCommand(api, { kind: "decision", body: { decision } }, key);
      if (result.ok) {
        setSentAt(result.status.checked_at);
        onStatus(result.status);
      } else {
        setFailure({ alert: result.alert, debug: result.debug });
        if (result.keyRejected) forgetDemoKey();
      }
    } catch (error) {
      // sendDemoCommand never throws; a throw here is a bug. Nothing is repeated.
      console.error("Demo decision failed unexpectedly", error instanceof Error ? error.name : "unknown");
      setFailure({ alert: NO_ANSWER, debug: null });
    } finally {
      inFlight.current = false;
      setPending(null);
    }
  };

  const waitingForPoll = sentAt !== null && status?.checked_at === sentAt;
  const reason = key === null ? NO_KEY : frozenReason;
  const enabled = view.kind === "pending" && reason === null && view.secondsLeft > 0n && pending === null && !waitingForPoll;
  const title = view.kind === "pending" ? view.title : "Recommendation";

  return (
    <Card aria-labelledby={titleId} className="flex flex-col gap-md">
      <div className="flex flex-wrap items-center gap-sm">
        <h2 id={titleId} className="text-label-lg text-fg">
          {title}
        </h2>
        {view.kind === "decided" ? <RecommendationChip state={view.state} /> : null}
      </div>
      {view.kind === "waiting" || view.kind === "none" ? <p className="text-body-md text-fg-muted">{view.text}</p> : null}
      {view.kind === "decided" ? view.lines.map((line) => <p key={line} className="text-body-md">{line}</p>) : null}
      {view.kind === "pending" ? (
        <>
          <p className="text-body-md">{view.text}</p>
          <p className="text-label-md text-fg tabular-nums" aria-live="polite">
            {view.countdown}
          </p>
          <div className="flex flex-wrap items-start gap-md">
            <Button variant="danger" disabled={!enabled} disabledReason={reason ?? undefined} loading={pending === "approve"} onClick={() => void decide("approve")}>
              Approve switchover
            </Button>
            <Button variant="secondary" disabled={!enabled} disabledReason={reason ?? undefined} loading={pending === "decline"} onClick={() => void decide("decline")}>
              Decline
            </Button>
          </div>
        </>
      ) : null}
      {failure ? (
        <div className="flex flex-col gap-xs">
          <InlineAlert variant={failure.alert.variant} title={failure.alert.title} announce>
            {failure.alert.detail}
          </InlineAlert>
          {failure.debug ? <DebugDetails debug={failure.debug} /> : null}
        </div>
      ) : null}
    </Card>
  );
};
