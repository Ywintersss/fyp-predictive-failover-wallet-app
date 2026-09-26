// @vitest-environment node
import { expect, test } from "vitest";
import { middleTruncate } from "./ids";

test("UUIDs keep the first 6 and last 4 characters (DESIGN.md 10.3)", () => {
  expect(middleTruncate("3f2a9c1e-0b6f-4a5b-9d51-3a2d7f6e81be")).toBe("3f2a9c…81be");
});

test("short IDs are never truncated", () => {
  expect(middleTruncate("abc123")).toBe("abc123");
  expect(middleTruncate("123456789012")).toBe("123456789012");
});
