// @vitest-environment node
import { expect, test, vi } from "vitest";
import { formatRelative } from "./relativeTime";

const now = new Date("2026-09-26T12:00:00Z");

test.each([
  ["2026-09-26T12:00:00Z", "now"],
  ["2026-09-26T11:58:00Z", "2 minutes ago"],
  ["2026-09-26T09:00:00Z", "3 hours ago"],
  ["2026-09-25T10:00:00Z", "yesterday"],
  ["2026-09-16T12:00:00Z", "last week"],
])("%s is %s", (iso, expected) => {
  expect(formatRelative(iso, now)).toBe(expected);
});

test("a malformed time is logged and shown as Unknown time", () => {
  const logged = vi.spyOn(console, "error").mockImplementation(() => undefined);
  expect(formatRelative("soon", now)).toBe("Unknown time");
  expect(logged).toHaveBeenCalled();
});
