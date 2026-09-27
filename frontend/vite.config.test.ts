// @vitest-environment node
import type { ConfigEnv, UserConfig } from "vite";
import { expect, test } from "vitest";
import config from "./vite.config";

const resolve = (mode: string) => (config as (env: ConfigEnv) => UserConfig)({ mode, command: "serve", isSsrBuild: false, isPreview: false });

test("mode mock turns the mock flag on and the /api proxy off", () => {
  const mock = resolve("mock");
  expect(mock.define).toEqual({ "import.meta.env.VITE_API_MOCK": JSON.stringify("true") });
  expect(mock.server?.proxy).toEqual({});
});

test("development mode proxies /api and defines nothing", () => {
  const dev = resolve("development");
  expect(dev.define).toEqual({});
  expect(dev.server?.proxy).toHaveProperty("/api");
});
