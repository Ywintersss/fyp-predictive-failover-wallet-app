import { useId, useState } from "react";
import { Card } from "../components/data/Card";
import { ghostId, LiveChart } from "../components/demo";
import { InlineAlert } from "../components/feedback/InlineAlert";
import { Field } from "../components/forms/Field";
import { Select } from "../components/forms/Select";
import type { RunChoice } from "./controls";
import { ARM_LABEL, otherArm } from "./report";
import type { DemoPhase, LiveSecond, Milestone } from "./types";
import { useGhostRun } from "./useGhostRun";

export type CompareWith = "other" | "same";

export type LiveChartCardProps = {
  /** The run the page shows (X1's, or this browser's choice before Start). */
  shown: RunChoice;
  seconds: LiveSecond[];
  milestones: Milestone[];
  phase: DemoPhase | null;
};

/** The recorded run's ID for "Compare with": the other arm's by default, or the same arm's. */
export const comparedGhostId = (shown: RunChoice, compare: CompareWith): string =>
  ghostId(shown.scenario, compare === "other" ? otherArm(shown.arm) : shown.arm);

/**
 * SCREENS 4.10 item 4: "Transfers per second", the live run beside a recorded one. B3's
 * LiveChart draws the chart, its sentences and its notes; this card adds the title, the
 * "Compare with" select and X7.
 */
export const LiveChartCard = ({ shown, seconds, milestones, phase }: LiveChartCardProps) => {
  const titleId = useId();
  const [compare, setCompare] = useState<CompareWith>("other");
  const { ghost, failed } = useGhostRun(comparedGhostId(shown, compare));
  const other = otherArm(shown.arm);

  return (
    <Card aria-labelledby={titleId} className="flex flex-col gap-md">
      <div className="flex flex-wrap items-end justify-between gap-md">
        <h2 id={titleId} className="text-label-lg text-fg">
          Transfers per second
        </h2>
        <Field label="Compare with">
          {(control) => (
            <Select {...control} value={compare} onChange={(event) => setCompare(event.target.value === "same" ? "same" : "other")}>
              <option value="other">{ARM_LABEL[other]}, recorded run (other arm)</option>
              <option value="same">{ARM_LABEL[shown.arm]}, recorded run (same arm)</option>
            </Select>
          )}
        </Field>
      </div>
      {failed ? <InlineAlert variant="warning" title="The recorded run could not be loaded. Reload the page to try again." /> : null}
      <LiveChart seconds={seconds} milestones={milestones} phase={phase} ghost={ghost} />
    </Card>
  );
};
