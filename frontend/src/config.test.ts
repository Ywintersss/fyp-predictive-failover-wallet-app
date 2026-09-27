// @vitest-environment node
import { expect, test } from "vitest";
import { resolveFlags } from "./config";

test.each([
  [{ DEV: true }, { debug: true, mock: false }],
  [{ DEV: false }, { debug: false, mock: false }],
  [{ DEV: false, VITE_DEBUG: "true" }, { debug: true, mock: false }],
  [{ DEV: false, VITE_DEBUG: "1" }, { debug: false, mock: false }],
  [{ DEV: false, VITE_API_MOCK: "true" }, { debug: false, mock: true }],
  [{ DEV: true, VITE_API_MOCK: "true" }, { debug: true, mock: true }],
])("%j resolves to %j: debug and mock are independent (SCREENS.md 2.3)", (env, expected) => {
  expect(resolveFlags(env)).toEqual(expected);
});
