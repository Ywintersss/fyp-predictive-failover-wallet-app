import type { ProxyOptions } from "vite";

export const API_TARGET = "http://localhost:8000";

/**
 * Dev-server proxy for /api. Off when MSW mocks are on (VITE_API_MOCK=true).
 * The proxy adds no retries or timeouts: the UI's own 5s abort is the only limit.
 */
export const apiProxy = (mockEnabled: boolean): Record<string, ProxyOptions> =>
  mockEnabled ? {} : { "/api": { target: API_TARGET, changeOrigin: false } };
