import { X_MAX, X_MIN } from "./chartMath";

/** Plot geometry shared by the chart's SVG parts. */
export type Scale = {
  width: number;
  height: number;
  left: number;
  right: number;
  top: number;
  bottom: number;
  yTop: number;
  /** Seconds from injection to x. The domain ends at X_MAX + 1 so the +90 bucket fits. */
  x: (t: number) => number;
  /** Transfers per second to y. */
  y: (value: number) => number;
  /** Width of one second in px. */
  step: number;
};

/** Label row height in px. Three label rows sit above the plot, then a row for numbered dots. */
export const ROW_H = 14;
/** Centre of the numbered-dot row, under the three label rows. */
export const DOT_Y = 3 * ROW_H + 9;
const MARGIN = { left: 36, right: 12, top: 3 * ROW_H + 20, bottom: 38 };

export const makeScale = (width: number, height: number, yTop: number): Scale => {
  const left = MARGIN.left;
  const right = Math.max(left + 1, width - MARGIN.right);
  const top = MARGIN.top;
  const bottom = Math.max(top + 1, height - MARGIN.bottom);
  const span = X_MAX + 1 - X_MIN;
  const step = (right - left) / span;
  return {
    width,
    height,
    left,
    right,
    top,
    bottom,
    yTop,
    step,
    x: (t) => left + (t - X_MIN) * step,
    y: (value) => bottom - (value / yTop) * (bottom - top),
  };
};

/** True when a second-wide bucket starting at t lies on the axis. */
export const onAxis = (t: number): boolean => t >= X_MIN && t <= X_MAX;

/**
 * Path for a per-second line through bucket centres. A gap of more than one second starts a
 * new segment, so a missing second is never drawn as a straight run.
 */
export const linePath = (points: { t: number; value: number }[], scale: Scale): string => {
  let previous: number | null = null;
  const parts: string[] = [];
  for (const { t, value } of points) {
    if (!onAxis(t)) continue;
    const command = previous !== null && t - previous === 1 ? "L" : "M";
    parts.push(`${command}${scale.x(t + 0.5).toFixed(1)} ${scale.y(value).toFixed(1)}`);
    previous = t;
  }
  return parts.join(" ");
};
