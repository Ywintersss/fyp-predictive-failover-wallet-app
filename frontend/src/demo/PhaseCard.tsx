import { Check, Circle, CircleDot, type LucideIcon } from "lucide-react";
import { useId } from "react";
import { Card } from "../components/data/Card";
import { EndReasonChip, PhaseChip } from "../components/demo";
import { InlineAlert } from "../components/feedback/InlineAlert";
import { Skeleton } from "../components/feedback/Skeleton";
import { cn } from "../lib/cn";
import { formatElapsed, formatTInj, MILESTONE_LABEL, msSince, orderMilestones, phaseWord, STEPS } from "./phases";
import type { DemoConnection } from "./polls";
import type { DemoStatus, Milestone } from "./types";

type StepState = { word: "Done" | "Now" | "Next"; icon: LucideIcon };
const DONE: StepState = { word: "Done", icon: Check };
const NOW: StepState = { word: "Now", icon: CircleDot };
const NEXT: StepState = { word: "Next", icon: Circle };

const timeFormat = new Intl.DateTimeFormat("en-MY", { timeStyle: "medium" });
const utcFormat = new Intl.DateTimeFormat("en-MY", { dateStyle: "medium", timeStyle: "medium", timeZone: "UTC" });

/** Local time with seconds, the UTC value in the tooltip (SCREENS 1.3). */
const MilestoneTime = ({ iso }: { iso: string }) => {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    console.error("Milestone time is not ISO 8601", iso);
    return <span>Unknown time</span>;
  }
  return (
    <time dateTime={iso} title={`${utcFormat.format(date)} UTC`} className="tabular-nums">
      {timeFormat.format(date)}
    </time>
  );
};

/** Under the steps, sorted by time, not by arrival. Also the chart markers' text alternative. */
const MilestoneList = ({ milestones }: { milestones: readonly Milestone[] }) => {
  const headingId = useId();
  const ordered = orderMilestones(milestones);
  if (ordered.length === 0) return null;
  return (
    <div className="flex flex-col gap-xs">
      <h3 id={headingId} className="text-label-md text-fg">
        Milestones
      </h3>
      {/* Numbered by position, so each row matches its numbered dot on the live chart. */}
      <ol aria-labelledby={headingId} className="flex flex-col divide-y divide-border">
        {ordered.map((milestone, index) => (
          <li key={`${milestone.kind}-${milestone.at}-${index}`} className="grid grid-cols-[1.5rem_1fr_auto_5rem] items-baseline gap-sm py-xs text-body-sm">
            <span data-testid="milestone-number" className="text-fg-muted tabular-nums">
              {index + 1}
            </span>
            <span className="text-fg">{MILESTONE_LABEL[milestone.kind]}</span>
            <span className="text-fg-muted">
              <MilestoneTime iso={milestone.at} />
            </span>
            <span className="text-right text-fg tabular-nums">{formatTInj(milestone.t_inj_s)}</span>
          </li>
        ))}
      </ol>
    </div>
  );
};

export type PhaseCardProps = { status: DemoStatus | null; connection: DemoConnection; nowMs: number };

/** SCREENS 4.10 item 3: the six steps, the current one and its time, then the milestones. */
export const PhaseCard = ({ status, connection, nowMs }: PhaseCardProps) => {
  const titleId = useId();
  const listId = useId();

  if (status === null) {
    return (
      <Card aria-labelledby={titleId} aria-busy="true" className="flex flex-col gap-md">
        <h2 id={titleId} className="text-label-lg text-fg">
          Run phases
        </h2>
        {connection === "connecting" ? <p className="text-body-sm text-fg-muted">Connecting to the control API</p> : null}
        <div className="grid gap-sm min-[960px]:grid-cols-6">
          {STEPS.map((step) => (
            <Skeleton key={step.phase} className="h-16" />
          ))}
        </div>
      </Card>
    );
  }

  const currentIndex = STEPS.findIndex((step) => step.phase === status.phase);
  const stateOf = (index: number): StepState => (currentIndex < 0 ? NEXT : index < currentIndex ? DONE : index === currentIndex ? NOW : NEXT);

  return (
    <Card aria-labelledby={titleId} className="flex flex-col gap-md">
      <div className="flex flex-wrap items-center justify-between gap-sm">
        <h2 id={titleId} className="text-label-lg text-fg">
          Run phases
        </h2>
        <PhaseChip phase={status.phase} />
      </div>
      <p className="sr-only" aria-live="polite">
        Phase: {phaseWord(status.phase)}
      </p>
      {status.phase === "blocked" ? (
        <InlineAlert variant="danger" title="The cluster needs manual recovery before the next run.">
          {status.message ? <p>{status.message}</p> : null}
          <p>The console checks again every 30 s.</p>
        </InlineAlert>
      ) : (
        <>
          <span id={listId} className="sr-only">
            Run phases
          </span>
          <ol aria-labelledby={listId} className="grid gap-sm min-[960px]:grid-cols-6">
            {STEPS.map((step, index) => {
              const state = stateOf(index);
              const current = state === NOW;
              return (
                <li
                  key={step.phase}
                  aria-current={current ? "step" : undefined}
                  className={cn("flex flex-col gap-xs rounded-md bg-muted p-sm", current && "border-l-2 border-accent")}
                >
                  <span className="inline-flex items-center gap-xs text-body-sm text-fg-muted">
                    <state.icon aria-hidden className="size-4" />
                    {state.word}
                  </span>
                  <span className="text-label-md text-fg">{step.label}</span>
                  <span className="text-body-sm text-fg-muted">{step.line}</span>
                  {current ? <span className="text-label-md text-fg tabular-nums">{formatElapsed(msSince(status.phase_since, nowMs))}</span> : null}
                </li>
              );
            })}
          </ol>
          {status.phase === "idle" ? (
            status.end_reason === null ? (
              <p className="text-body-sm text-fg-muted">No run in progress</p>
            ) : (
              <div className="flex flex-col gap-xs text-body-sm">
                <p className="flex flex-wrap items-center gap-xs text-fg">
                  Last run: <EndReasonChip reason={status.end_reason} />
                </p>
                {/* D605: after a completed run X1's message describes the reset, not the run; the report card says how it went. */}
                {status.message && status.end_reason !== "completed" ? <p className="text-fg-muted">{status.message}</p> : null}
              </div>
            )
          ) : status.message ? (
            <p className="text-body-sm text-fg-muted">{status.message}</p>
          ) : null}
        </>
      )}
      <MilestoneList milestones={status.milestones} />
    </Card>
  );
};
