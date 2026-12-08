import { stackLabels, X_MAX, X_MIN } from "./chartMath";
import { MILESTONE_SHORT_LABEL } from "./milestoneLabels";
import type { PlacedMilestone } from "./placement";
import { ROW_H, type Scale } from "./scale";

export type Marker = PlacedMilestone & {
  run: "live" | "recorded";
  /** 1-based position in that run's milestones sorted by time: the number a dot shows. */
  number: number;
};

/** Rough label width for label-sm (12px) text; only used to decide stacking. */
const labelWidth = (text: string): number => text.length * 6.5 + 4;

const formatT = (t: number): string => `${t >= 0 ? "+" : ""}${t.toFixed(1)} s`;

/** Numbers a run's milestones by time, so a dot matches the milestone list on the page. */
export const numberMarkers = (placed: PlacedMilestone[], run: Marker["run"]): Marker[] =>
  [...placed].sort((a, b) => a.t_inj_s - b.t_inj_s).map((m, index) => ({ ...m, run, number: index + 1 }));

/**
 * Full-height milestone lines (DESIGN 10.8.1 item 5): solid `stroke-fg` for this run, dashed
 * `stroke-fg-muted` for the recorded run. Short labels stack in up to three rows above the plot;
 * past that a numbered dot stands in. Every marker has a <title>. Internal to LiveChart.
 */
export const MilestoneMarkers = ({ markers, scale }: { markers: Marker[]; scale: Scale }) => {
  const visible = markers.filter((m) => m.t_inj_s >= X_MIN && m.t_inj_s <= X_MAX + 1).sort((a, b) => a.t_inj_s - b.t_inj_s);
  const rows = stackLabels(visible.map((m) => ({ x: scale.x(m.t_inj_s), width: labelWidth(MILESTONE_SHORT_LABEL[m.kind]) })));
  return (
    <g data-part="milestones">
      {visible.map((m, index) => {
        const x = scale.x(m.t_inj_s);
        const label = MILESTONE_SHORT_LABEL[m.kind];
        const row = rows[index] ?? null;
        const runWord = m.run === "live" ? "This run" : "Recorded run";
        const lineClass = m.run === "live" ? "stroke-fg" : "stroke-fg-muted";
        const textClass = m.run === "live" ? "fill-fg" : "fill-fg-muted";
        return (
          <g key={`${m.run}-${m.kind}-${index}`} data-marker={m.run} data-kind={m.kind}>
            <title>{`${runWord}: ${label}, ${formatT(m.t_inj_s)} from the fault (milestone ${m.number})`}</title>
            <line
              x1={x}
              x2={x}
              y1={scale.top}
              y2={scale.bottom}
              className={lineClass}
              strokeWidth={1}
              strokeDasharray={m.run === "recorded" ? "4 3" : undefined}
            />
            {row !== null ? (
              <text x={x + 2} y={(row + 1) * ROW_H} className={`${textClass} text-label-sm`}>
                {label}
              </text>
            ) : (
              <g data-dot={m.number}>
                <circle cx={x} cy={scale.top + 8} r={7} className="fill-surface stroke-fg" strokeWidth={1} />
                <text x={x} y={scale.top + 11} textAnchor="middle" className="fill-fg text-label-sm tabular-nums">
                  {m.number}
                </text>
              </g>
            )}
          </g>
        );
      })}
    </g>
  );
};
