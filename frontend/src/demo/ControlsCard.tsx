import { useId, useRef, useState } from "react";
import { useApi } from "../app/ApiContext";
import { useFreezeReason, useRunStatus } from "../app/runStatus";
import { Button } from "../components/actions/Button";
import { Card } from "../components/data/Card";
import { Dialog } from "../components/disclosure/Dialog";
import { DebugDetails } from "../components/failover/DebugDetails";
import { InlineAlert } from "../components/feedback/InlineAlert";
import { SegmentedControl } from "../components/forms/SegmentedControl";
import type { RequestDebug } from "../lib/api";
import { NO_ANSWER, type DemoAlert } from "./alerts";
import { sendDemoCommand, type DemoCommand } from "./client";
import { controlState, countdownLine, REASON, shownChoice, type RunChoice } from "./controls";
import { forgetDemoKey, useDemoKey } from "./keyStore";
import { KeyField } from "./KeyField";
import { isApplyingFault } from "./phases";
import type { DemoConnection } from "./polls";
import type { DemoArm, DemoScenario, DemoStatus } from "./types";

const SCENARIO_OPTIONS = [
  { value: "slow-then-crash", label: "Slow then crash" },
  { value: "slow-recovers", label: "Slow, then recovers" },
] as const satisfies ReadonlyArray<{ value: DemoScenario; label: string }>;

const SCENARIO_HELP: Record<DemoScenario, string> = {
  "slow-then-crash": "The primary slows down, freezes 45 s later and is killed.",
  "slow-recovers": "The primary slows down for 120 s and recovers by itself. A failover here is a false failover.",
};

const ARM_OPTIONS = [
  { value: "reactive", label: "Reactive" },
  { value: "proactive", label: "Proactive (threshold 0.25)" },
  { value: "recommend", label: "Recommend (threshold 0.25)" },
] as const satisfies ReadonlyArray<{ value: DemoArm; label: string }>;

/** SCREENS 4.10.x item 1: shown under the arm control while recommend is the arm shown. */
const RECOMMEND_HELP =
  "The control plane recommends a switchover when the health score reaches 0.25. Anyone with the key can approve or decline it within 15 seconds. If nobody decides, nothing happens and Patroni deals with any failure itself.";

export type ControlsCardProps = {
  status: DemoStatus | null;
  connection: DemoConnection;
  /** This browser's scenario and arm, held by the page so the live chart can follow them. */
  choice: RunChoice;
  onChoice: (choice: RunChoice) => void;
  /** A 202 DemoStatus, shown at once until the next X1 poll replaces it (D377). */
  onStatus: (status: DemoStatus) => void;
  nowMs: number;
};

type Failure = { alert: DemoAlert; debug: RequestDebug | null };

/** SCREENS 4.10 item 2: key, scenario, arm, and Start, Inject fault and Abort. */
export const ControlsCard = ({ status, connection, choice, onChoice, onStatus, nowMs }: ControlsCardProps) => {
  const api = useApi();
  // X3 to X6 stop during the read freeze (SCREENS 1.6); an evaluation run says so in SCREENS 4.10's words.
  const { running } = useRunStatus();
  const freezeReason = useFreezeReason();
  const frozenReason = running ? REASON.evaluation : freezeReason;
  const key = useDemoKey();
  const titleId = useId();
  const [pending, setPending] = useState<DemoCommand["kind"] | null>(null);
  const [failure, setFailure] = useState<Failure | null>(null);
  const [confirmAbort, setConfirmAbort] = useState(false);
  // One press at a time from this browser; a POST is never repeated by the page (SCREENS 1.4 item 5).
  const inFlight = useRef(false);

  const states = controlState({ status, connection, keyAccepted: key !== null, frozenReason });
  // From Start until idle, the controls show X1's run, not this browser's choice (SCREENS 4.10).
  const idle = status?.phase === "idle" && connection === "ok";
  const { scenario: shownScenario, arm: shownArm } = shownChoice(status, connection, choice);
  const countdown = countdownLine(status, nowMs);
  const applying = isApplyingFault(status);

  const run = async (command: DemoCommand) => {
    if (inFlight.current || key === null || frozenReason !== null) return;
    inFlight.current = true;
    setPending(command.kind);
    setFailure(null);
    try {
      const result = await sendDemoCommand(api, command, key);
      if (result.ok) {
        onStatus(result.status);
      } else {
        setFailure({ alert: result.alert, debug: result.debug });
        if (result.keyRejected) forgetDemoKey();
      }
    } catch (error) {
      // sendDemoCommand never throws; a throw here is a bug. Nothing is repeated.
      console.error("Demo command failed unexpectedly", error instanceof Error ? error.name : "unknown");
      setFailure({ alert: NO_ANSWER, debug: null });
    } finally {
      inFlight.current = false;
      setPending(null);
    }
  };

  return (
    <Card aria-labelledby={titleId} className="flex flex-col gap-md">
      <h2 id={titleId} className="text-label-lg text-fg">
        Controls
      </h2>
      <KeyField disabledReason={frozenReason} />
      <fieldset disabled={!idle} className="flex flex-col gap-md disabled:opacity-70">
        <legend className="sr-only">Run settings</legend>
        <div className="flex flex-col gap-xs">
          <span className="text-label-md text-fg">Scenario</span>
          <SegmentedControl legend="Scenario" name="demo-scenario" options={SCENARIO_OPTIONS} value={shownScenario} onChange={(scenario) => onChoice({ ...choice, scenario })} />
          <p className="text-body-sm text-fg-muted">{SCENARIO_HELP[shownScenario]}</p>
        </div>
        <div className="flex flex-col gap-xs">
          <span className="text-label-md text-fg">Arm</span>
          <SegmentedControl legend="Arm" name="demo-arm" options={ARM_OPTIONS} value={shownArm} onChange={(arm) => onChoice({ ...choice, arm })} />
          {shownArm === "recommend" ? <p className="text-body-sm text-fg-muted">{RECOMMEND_HELP}</p> : null}
        </div>
      </fieldset>
      <div className="flex flex-wrap items-start gap-md">
        <Button
          variant="primary"
          disabled={!states.start.enabled}
          disabledReason={states.start.reason ?? undefined}
          loading={pending === "start"}
          onClick={() => void run({ kind: "start", body: { arm: choice.arm, scenario: choice.scenario } })}
        >
          Start
        </Button>
        <div className="flex flex-col gap-xs">
          <Button
            variant="danger"
            disabled={!states.inject.enabled}
            disabledReason={applying ? undefined : (states.inject.reason ?? undefined)}
            loading={pending === "fault" || applying}
            onClick={() => void run({ kind: "fault" })}
          >
            Inject fault
          </Button>
          {applying ? <p className="text-body-sm text-fg-muted">Applying the fault. It reaches the primary in a few seconds.</p> : null}
          {countdown ? <p className="text-body-sm text-fg-muted tabular-nums">{countdown}</p> : null}
        </div>
        <Button
          variant="secondary"
          disabled={!states.abort.enabled}
          disabledReason={states.abort.reason ?? undefined}
          loading={pending === "abort"}
          onClick={() => setConfirmAbort(true)}
        >
          Abort
        </Button>
      </div>
      {failure ? (
        <div className="flex flex-col gap-xs">
          <InlineAlert variant={failure.alert.variant} title={failure.alert.title} announce>
            {failure.alert.detail}
          </InlineAlert>
          {failure.debug ? <DebugDetails debug={failure.debug} /> : null}
        </div>
      ) : null}
      <Dialog
        open={confirmAbort}
        onClose={() => setConfirmAbort(false)}
        title="Abort this run?"
        footer={
          <>
            <Button variant="secondary" onClick={() => setConfirmAbort(false)}>
              Keep running
            </Button>
            <Button
              variant="danger"
              onClick={() => {
                setConfirmAbort(false);
                void run({ kind: "abort" });
              }}
            >
              Abort run
            </Button>
          </>
        }
      >
        <p className="text-body-md">The load stops, the fault is removed and the cluster resets. This takes about 2 minutes.</p>
      </Dialog>
    </Card>
  );
};
