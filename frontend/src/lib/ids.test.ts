// @vitest-environment node
import { expect, test } from "vitest";
import { isUuid, middleTruncate } from "./ids";

test("UUIDs keep the first 6 and last 4 characters (DESIGN.md 10.3)", () => {
  expect(middleTruncate("3f2a9c1e-0b6f-4a5b-9d51-3a2d7f6e81be")).toBe("3f2a9c…81be");
});

test("short IDs are never truncated", () => {
  expect(middleTruncate("abc123")).toBe("abc123");
  expect(middleTruncate("123456789012")).toBe("123456789012");
});

test.each([
  ["4b1f0c52-6a3e-4d8b-9c21-7e5a1d9f3b60", true],
  ["4B1F0C52-6A3E-4D8B-9C21-7E5A1D9F3B60", true],
  ["4b1f0c52-6a3e-4d8b-9c21-7e5a1d9f3b6", false],
  [" 4b1f0c52-6a3e-4d8b-9c21-7e5a1d9f3b60", false],
  ["not-an-id", false],
  ["", false],
])("isUuid(%j) is %s", (value, expected) => {
  expect(isUuid(value)).toBe(expected);
});
