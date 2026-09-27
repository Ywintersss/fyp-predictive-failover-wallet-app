// @vitest-environment node
import { expect, test } from "vitest";
import { compareInstants, instantToNanos } from "./instants";

test.each([
  ["2026-09-26T10:00:00Z", "2026-09-26T10:00:01Z", -1],
  ["2026-09-26T10:00:01Z", "2026-09-26T10:00:00Z", 1],
  ["2026-09-26T10:00:00.000Z", "2026-09-26T10:00:00Z", 0],
  ["2026-09-26T18:00:00+08:00", "2026-09-26T10:00:00Z", 0],
  // Python sends microseconds; Date.parse would drop the last three digits and call these equal.
  ["2026-09-26T10:00:00.123456+00:00", "2026-09-26T10:00:00.123457+00:00", -1],
])("compareInstants(%s, %s) is %s", (a, b, expected) => {
  expect(compareInstants(a, b)).toBe(expected);
});

test("a malformed timestamp throws instead of comparing as zero", () => {
  expect(() => instantToNanos("yesterday")).toThrow(RangeError);
  expect(() => instantToNanos("2026-09-26T10:00:00")).toThrow(RangeError);
});
