import { expect, test } from "vitest";
import { lastTenSummary, stackLabels, xTicks, yMax } from "./chartMath";

test("y range is at least 40", () => {
  expect(yMax([])).toBe(40);
  expect(yMax([0, 12, 39])).toBe(40);
  expect(yMax([40])).toBe(40);
});

test("y range is the data maximum rounded up to 10 above 40", () => {
  expect(yMax([41])).toBe(50);
  expect(yMax([3, 91, 7])).toBe(100);
  expect(yMax([90])).toBe(90);
});

test("x ticks every 15 s, every 30 s when narrow", () => {
  expect(xTicks(false)).toEqual([-60, -45, -30, -15, 0, 15, 30, 45, 60, 75, 90]);
  expect(xTicks(true)).toEqual([-60, -30, 0, 30, 60, 90]);
});

test("last 10 s sums this run's last 10 placed seconds and the recorded run over the same range", () => {
  const live = Array.from({ length: 15 }, (_, i) => ({ t_inj_s: i, ok: 2, failed: i >= 10 ? 1 : 0 }));
  const ghost = Array.from({ length: 151 }, (_, i) => ({ t_inj_s: i - 60, transfers_ok: 3, transfers_failed: i - 60 === 14 ? 5 : 0 }));
  // Last 10 live seconds are t 5 to 14.
  expect(lastTenSummary(live, ghost)).toEqual({ live: { ok: 20, failed: 5 }, recorded: { ok: 30, failed: 5 } });
});

test("last 10 s with fewer than 10 live seconds and with no recorded run", () => {
  const live = [
    { t_inj_s: -1, ok: 4, failed: 0 },
    { t_inj_s: 0, ok: 5, failed: 1 },
  ];
  expect(lastTenSummary(live, null)).toEqual({ live: { ok: 9, failed: 1 }, recorded: null });
  expect(lastTenSummary([], null)).toBeNull();
});

test("labels stack in up to three rows, then fall back to numbered dots", () => {
  // Four labels at the same x need three rows plus one dot.
  const rows = stackLabels([
    { x: 100, width: 40 },
    { x: 100, width: 40 },
    { x: 100, width: 40 },
    { x: 100, width: 40 },
    { x: 300, width: 40 },
  ]);
  expect(rows).toEqual([0, 1, 2, null, 0]);
});
