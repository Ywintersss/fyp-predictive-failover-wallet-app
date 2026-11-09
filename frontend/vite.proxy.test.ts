// @vitest-environment node
import { expect, test } from "vitest";
import { DEFAULT_API_TARGET, apiProxy, resolveApiTarget } from "./vite.proxy";

test("proxies /api to the given target when mocks are off, with the Host header unchanged", () => {
  expect(apiProxy(false, "http://wallet.local:8080")).toEqual({
    "/api": { target: "http://wallet.local:8080", changeOrigin: false },
  });
});

test("no proxy when mocks are on, so no request leaves the browser", () => {
  expect(apiProxy(true, DEFAULT_API_TARGET)).toEqual({});
});

test("the target defaults to the local services", () => {
  expect(DEFAULT_API_TARGET).toBe("http://localhost:8000");
  expect(resolveApiTarget(undefined)).toBe(DEFAULT_API_TARGET);
  expect(resolveApiTarget("")).toBe(DEFAULT_API_TARGET);
});

test.each(["http://localhost:8000", "https://wallet.example.test", "http://127.0.0.1:18080/"])(
  "accepts %s",
  (target) => {
    expect(resolveApiTarget(target)).toBe(target);
  },
);

test.each(["localhost:8000", "ftp://wallet", "HTTP//nope", " http://localhost:8000", "ws://localhost:8000"])(
  "refuses %s with a message naming the variable",
  (target) => {
    expect(() => resolveApiTarget(target)).toThrow(/WALLET_API_TARGET must start with http:\/\/ or https:\/\//);
  },
);
