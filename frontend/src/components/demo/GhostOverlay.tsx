import { linePath, onAxis, type Scale } from "./scale";
import type { GhostRun } from "./types";

/**
 * The recorded run (X7) on the chart: failed transfers as outlined, hatched bars, ok
 * transfers as a dashed 2px line (DESIGN 10.8.1 item 2). Internal to LiveChart.
 */
export const GhostOverlay = ({ ghost, scale, hatchId }: { ghost: GhostRun; scale: Scale; hatchId: string }) => {
  const barWidth = Math.max(scale.step - 1, 0.5); // 1px gap between seconds
  const points = [...ghost.seconds]
    .sort((a, b) => a.t_inj_s - b.t_inj_s)
    .map((s) => ({ t: s.t_inj_s, value: s.transfers_ok }));
  return (
    <g data-series="recorded">
      {ghost.seconds
        .filter((s) => s.transfers_failed > 0 && onAxis(s.t_inj_s))
        .map((s) => (
          <rect
            key={s.t_inj_s}
            data-series="recorded-failed"
            data-t={s.t_inj_s}
            x={scale.x(s.t_inj_s) + 0.5}
            y={scale.y(s.transfers_failed)}
            width={barWidth}
            height={scale.bottom - scale.y(s.transfers_failed)}
            fill={`url(#${hatchId})`}
            className="stroke-fg-muted"
            strokeWidth={1}
          />
        ))}
      <path d={linePath(points, scale)} data-series="recorded-ok" fill="none" className="stroke-fg-muted" strokeWidth={2} strokeDasharray="6 4" />
    </g>
  );
};

/** The 1px diagonal hatch used by the recorded failed bars and their legend swatch. */
export const HatchPattern = ({ id }: { id: string }) => (
  <pattern id={id} width={4} height={4} patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
    <line x1={0} y1={0} x2={0} y2={4} className="stroke-fg-muted" strokeWidth={1} />
  </pattern>
);
