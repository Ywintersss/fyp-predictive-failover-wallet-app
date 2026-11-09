// @vitest-environment node
import type { ConfigEnv, UserConfig } from "vite";
import { afterEach, expect, test, vi } from "vitest";
import config from "./vite.config";

const resolve = (mode: string) => (config as (env: ConfigEnv) => UserConfig)({ mode, command: "serve", isSsrBuild: false, isPreview: false });

afterEach(() => {
  vi.unstubAllEnvs();
});

test("mode mock turns the mock flag on and the /api proxy off", () => {
  const mock = resolve("mock");
  expect(mock.define).toEqual({ "import.meta.env.VITE_API_MOCK": JSON.stringify("true") });
  expect(mock.server?.proxy).toEqual({});
});

test("development mode proxies /api to localhost:8000 by default and defines nothing", () => {
  vi.stubEnv("WALLET_API_TARGET", "");
  const dev = resolve("development");
  expect(dev.define).toEqual({});
  expect(dev.server?.proxy).toEqual({ "/api": { target: "http://localhost:8000", changeOrigin: false } });
});

test("WALLET_API_TARGET from the environment sets the proxy target (D192)", () => {
  vi.stubEnv("WALLET_API_TARGET", "http://127.0.0.1:18080");
  expect(resolve("development").server?.proxy).toEqual({
    "/api": { target: "http://127.0.0.1:18080", changeOrigin: false },
  });
});

test("a target without http:// or https:// stops start-up", () => {
  vi.stubEnv("WALLET_API_TARGET", "localhost:18080");
  expect(() => resolve("development")).toThrow(/WALLET_API_TARGET/);
});

test("the target is never defined for the client bundle", () => {
  vi.stubEnv("WALLET_API_TARGET", "http://127.0.0.1:18080");
  expect(JSON.stringify(resolve("development").define)).not.toContain("WALLET_API_TARGET");
});
