// @vitest-environment node
import { expect, test } from "vitest";
import { API_TARGET, apiProxy } from "./vite.proxy";

test("proxies /api to the local services when mocks are off", () => {
  expect(apiProxy(false)).toEqual({ "/api": { target: API_TARGET, changeOrigin: false } });
  expect(API_TARGET).toBe("http://localhost:8000");
});

test("no proxy when mocks are on, so no request leaves the browser", () => {
  expect(apiProxy(true)).toEqual({});
});
