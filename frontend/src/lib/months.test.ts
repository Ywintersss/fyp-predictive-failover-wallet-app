// @vitest-environment node
import { expect, test } from "vitest";
import { currentMonthKl, monthLabel, monthStart, recentMonths, todayKl } from "./months";

test("months are counted in Asia/Kuala_Lumpur (G5): 16:30 UTC on 30 September is 1 October there", () => {
  const now = new Date("2026-09-30T16:30:00Z");
  expect(todayKl(now)).toBe("2026-10-01");
  expect(currentMonthKl(now)).toBe("2026-10");
});

test("the current month and the 5 before it, newest first, across a year boundary", () => {
  expect(recentMonths(new Date("2026-02-10T04:00:00Z"), 6)).toEqual(["2026-02", "2026-01", "2025-12", "2025-11", "2025-10", "2025-09"]);
});

test("labels and month starts", () => {
  expect(monthLabel("2026-09")).toBe("September 2026");
  expect(monthStart("2026-09")).toBe("2026-09-01");
});
