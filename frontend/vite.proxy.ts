import type { ProxyOptions } from "vite";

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
 * Dev-server proxy for /api. Off when MSW mocks are on (VITE_API_MOCK=true).
 * changeOrigin stays false: the Ingress routes on paths only, so the Host header passes through.
 * The proxy adds no retries or timeouts: the UI's own 5s abort is the only limit.
 */
export const apiProxy = (mockEnabled: boolean, target: string): Record<string, ProxyOptions> =>
  mockEnabled ? {} : { "/api": { target, changeOrigin: false } };
