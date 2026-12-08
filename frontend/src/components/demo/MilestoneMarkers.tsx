import { stackLabels, X_MAX, X_MIN } from "./chartMath";
import { MILESTONE_SHORT_LABEL } from "./milestoneLabels";
import type { PlacedMilestone } from "./placement";
import { DOT_Y, ROW_H, type Scale } from "./scale";

export type Marker = PlacedMilestone & {
  run: "live" | "recorded";
  /** 1-based position in that run's milestones sorted by time: the number a live dot shows. */
  number: number;
};

/** A marker that is on the axis, with where its label goes: a label row, or a dot showing `dot`. */
export type LaidOutMarker = Marker & { x: number; row: number | null; dot: string | null };

/** Rough label width for label-sm (12px) text; only used to decide stacking. */
const labelWidth = (text: string): number => text.length * 6.5 + 4;

export const formatT = (t: number): string => `${t >= 0 ? "+" : ""}${t.toFixed(1)} s`;

/** Numbers a run's milestones by time, so a live dot matches the milestone list on the page. */
export const numberMarkers = (placed: PlacedMilestone[], run: Marker["run"]): Marker[] =>
  [...placed].sort((a, b) => a.t_inj_s - b.t_inj_s).map((m, index) => ({ ...m, run, number: index + 1 }));

/**
 * Drops markers off the axis, stacks labels in up to three rows and gives the rest a dot.
 * A live dot shows the milestone's number in X1's list. The page's list holds only X1's
 * milestones, so a recorded dot gets its own sequence R1, R2 ... by time instead.
 */
export const layoutMarkers = (markers: Marker[], scale: Scale): LaidOutMarker[] => {
  const visible = markers.filter((m) => m.t_inj_s >= X_MIN && m.t_inj_s <= X_MAX + 1).sort((a, b) => a.t_inj_s - b.t_inj_s);
  const rows = stackLabels(visible.map((m) => ({ x: scale.x(m.t_inj_s), width: labelWidth(MILESTONE_SHORT_LABEL[m.kind]) })));
  let recordedDots = 0;
  return visible.map((m, index) => {
    const row = rows[index] ?? null;
    let dot: string | null = null;
    if (row === null) {
      if (m.run === "live") dot = `${m.number}`;
      else {
        recordedDots += 1;
        dot = `R${recordedDots}`;
      }
    }
    return { ...m, x: scale.x(m.t_inj_s), row, dot };
  });
};

const markerTitle = (m: LaidOutMarker): string => {
  const runWord = m.run === "live" ? "This run" : "Recorded run";
  const base = `${runWord}: ${MILESTONE_SHORT_LABEL[m.kind]}, ${formatT(m.t_inj_s)} from the fault`;
  if (m.run === "live") return `${base} (milestone ${m.number})`;
  return m.dot === null ? base : `${base} (${m.dot})`;
};

/**
 * Full-height milestone lines (DESIGN 10.8.1 item 5): solid `stroke-fg` for this run, dashed
 * `stroke-fg-muted` for the recorded run. Short labels stack in up to three rows above the plot;
 * past that a dot stands in. Every marker has a <title>. Internal to LiveChart.
 */
export const MilestoneMarkers = ({ markers, scale }: { markers: LaidOutMarker[]; scale: Scale }) => (
  <g data-part="milestones">
    {markers.map((m, index) => {
      const lineClass = m.run === "live" ? "stroke-fg" : "stroke-fg-muted";
      const textClass = m.run === "live" ? "fill-fg" : "fill-fg-muted";
      return (
        <g key={`${m.run}-${m.kind}-${index}`} data-marker={m.run} data-kind={m.kind}>
          <title>{markerTitle(m)}</title>
          <line
            x1={m.x}
            x2={m.x}
            y1={scale.top}
            y2={scale.bottom}
            className={lineClass}
            strokeWidth={1}
            strokeDasharray={m.run === "recorded" ? "4 3" : undefined}
          />
          {m.row !== null && (
            <text x={m.x + 2} y={(m.row + 1) * ROW_H} className={`${textClass} text-label-sm`}>
              {MILESTONE_SHORT_LABEL[m.kind]}
            </text>
          )}
          {m.dot !== null && (
            <g data-dot={m.dot}>
              <circle cx={m.x} cy={DOT_Y} r={m.dot.length > 1 ? 9 : 7} className="fill-surface stroke-fg" strokeWidth={1} />
              <text x={m.x} y={DOT_Y + 3} textAnchor="middle" className="fill-fg text-label-sm tabular-nums">
                {m.dot}
              </text>
            </g>
          )}
        </g>
      );
    })}
  </g>
);
