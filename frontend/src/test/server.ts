import { setupServer } from "msw/node";
import { createApiClient, type ApiClient } from "../lib/api";

/** One MSW server for the whole test run; each test installs its own handlers. */
export const server = setupServer();

/** Every request the app made, as "METHOD /path?query", for the read-freeze tests. */
export const requestLog: string[] = [];
server.events.on("request:start", ({ request }) => {
  const url = new URL(request.url);
  requestLog.push(`${request.method} ${url.pathname}${url.search}`);
});
export const resetRequestLog = (): void => {
  requestLog.length = 0;
};

/**
 * Node's fetch needs an absolute URL, and MSW patches globalThis.fetch after this module
 * loads, so the client looks fetch up on every call.
 */
export const testApiClient = (timeoutMs = 200): ApiClient =>
  createApiClient({ baseUrl: "http://localhost", timeoutMs, fetch: (request) => globalThis.fetch(request) });
