// @vitest-environment node
import { describe, expect, test } from "vitest";
import { DEFAULT_API_TARGET, apiProxy, demoProxyNote, resolveApiTarget, resolveDemoTarget } from "./vite.proxy";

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

describe("the demo console's control API (plan 11.3, ruling A)", () => {
  test("WALLET_DEMO_TARGET adds /api/demo ahead of /api", () => {
    const proxy = apiProxy(false, "http://localhost:8000", "https://control.example.test");
    expect(Object.keys(proxy)).toEqual(["/api/demo", "/api"]);
    expect(proxy["/api/demo"]).toEqual({ target: "https://control.example.test", changeOrigin: true });
    expect(proxy["/api"]).toEqual({ target: "http://localhost:8000", changeOrigin: false });
  });

  test("unset adds no entry, and the note says /api/demo goes to the wallet API", () => {
    expect(apiProxy(false, "http://localhost:8000", null)).toEqual({ "/api": { target: "http://localhost:8000", changeOrigin: false } });
    expect(demoProxyNote(false, null)).toBe("WALLET_DEMO_TARGET is not set: /api/demo goes to the wallet API target.");
  });

  test("no note when the demo target is set or mocks are on", () => {
    expect(demoProxyNote(false, "http://localhost:8010")).toBeNull();
    expect(demoProxyNote(true, null)).toBeNull();
  });

  test("mocks on: no proxy at all, demo target or not", () => {
    expect(apiProxy(true, DEFAULT_API_TARGET, "http://localhost:8010")).toEqual({});
  });

  test.each([undefined, ""])("an unset target (%s) is null", (raw) => {
    expect(resolveDemoTarget(raw)).toBeNull();
  });

  test("a target without http:// or https:// stops start-up, naming the variable", () => {
    expect(() => resolveDemoTarget("control:8010")).toThrow(/WALLET_DEMO_TARGET must start with http:\/\/ or https:\/\//);
    expect(resolveDemoTarget("http://localhost:8010")).toBe("http://localhost:8010");
  });
});
