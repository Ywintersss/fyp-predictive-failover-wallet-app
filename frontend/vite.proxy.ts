import type { Plugin, ProxyOptions } from "vite";

export const DEFAULT_API_TARGET = "http://localhost:8000";

const HTTP_URL = /^https?:\/\//;

/**
 * The dev-server proxy target from WALLET_API_TARGET (D192). The name has no VITE_ prefix,
 * so Vite never exposes it to the client bundle. Unset or empty means the local services.
 * Anything else must be an http:// or https:// URL; a bad value stops start-up here,
 * instead of failing every /api request later with a proxy error.
 */
export const resolveApiTarget = (raw: string | undefined): string => {
  if (raw === undefined || raw === "") return DEFAULT_API_TARGET;
  if (!HTTP_URL.test(raw)) {
    throw new Error(`WALLET_API_TARGET must start with http:// or https:// (got "${raw}")`);
  }
  return raw;
};

/**
 * The demo console's control API target from WALLET_DEMO_TARGET (plan 11.3, ruling A).
 * Server-side only like WALLET_API_TARGET (D192). Unset or empty is null: no /api/demo entry.
 */
export const resolveDemoTarget = (raw: string | undefined): string | null => {
  if (raw === undefined || raw === "") return null;
  if (!HTTP_URL.test(raw)) {
    throw new Error(`WALLET_DEMO_TARGET must start with http:// or https:// (got "${raw}")`);
  }
  return raw;
};

/**
 * Dev-server proxy for /api. Off when MSW mocks are on (VITE_API_MOCK=true).
 * changeOrigin stays false: the Ingress routes on paths only, so the Host header passes through.
 * The proxy adds no retries or timeouts: the UI's own 5s abort is the only limit.
 * Critical: /api/demo comes first, because the first matching entry wins, as in vercel.json
 * (plan 11.3). Its Host is the target's own (changeOrigin true): the control hostname behind
 * the tunnel is routed by host name, and a local control API ignores Host.
 */
export const apiProxy = (mockEnabled: boolean, target: string, demoTarget: string | null = null): Record<string, ProxyOptions> => {
  if (mockEnabled) return {};
  const demo: Record<string, ProxyOptions> = demoTarget === null ? {} : { "/api/demo": { target: demoTarget, changeOrigin: true } };
  return { ...demo, "/api": { target, changeOrigin: false } };
};

/** The one line logged at dev-server start when /api/demo has no target of its own. */
export const demoProxyNote = (mockEnabled: boolean, demoTarget: string | null): string | null =>
  mockEnabled || demoTarget !== null ? null : "WALLET_DEMO_TARGET is not set: /api/demo goes to the wallet API target.";

/** Logs demoProxyNote once when the dev server starts; does nothing in a build. */
export const demoProxyNotePlugin = (note: string | null): Plugin => ({
  name: "demo-proxy-note",
  apply: "serve",
  configureServer(server) {
    if (note !== null) server.config.logger.info(note);
  },
});
