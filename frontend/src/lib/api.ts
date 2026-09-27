import createClient, { type Middleware } from "openapi-fetch";
import type { components, paths } from "../api/schema";
import { flags } from "../config";

/** Fixed UI request timeout (brief rule 3). The server's own limits are shorter. */
export const REQUEST_TIMEOUT_MS = 5000;

export type ErrorCode = components["schemas"]["ErrorCode"];
export type ErrorEnvelope = components["schemas"]["ErrorEnvelope"];

export const ERROR_CODES = [
  "VALIDATION_ERROR",
  "SAME_ACCOUNT",
  "CURRENCY_MISMATCH",
  "INSUFFICIENT_FUNDS",
  "ACCOUNT_NOT_FOUND",
  "TRANSACTION_NOT_FOUND",
  "IDEMPOTENCY_CONFLICT",
  "DB_UNAVAILABLE",
  "UPSTREAM_UNAVAILABLE",
  "INTERNAL_ERROR",
] as const satisfies readonly ErrorCode[];

// Compile-time check: fails typecheck if the contract gains a code this list lacks.
type MissingCodes = Exclude<ErrorCode, (typeof ERROR_CODES)[number]>;
export const ERROR_CODES_COMPLETE: [MissingCodes] extends [never] ? true : never = true;

/** Adds AbortSignal.timeout to every request. A caller's own signal still aborts too. */
export const timeoutMiddleware = (timeoutMs: number): Middleware => ({
  onRequest({ request }) {
    return new Request(request, { signal: AbortSignal.any([request.signal, AbortSignal.timeout(timeoutMs)]) });
  },
});

export type ApiClientOptions = {
  baseUrl?: string;
  fetch?: (input: Request) => Promise<Response>;
  timeoutMs?: number;
};

export const createApiClient = ({ baseUrl = "", fetch, timeoutMs = REQUEST_TIMEOUT_MS }: ApiClientOptions = {}) => {
  const client = createClient<paths>({ baseUrl, ...(fetch ? { fetch } : {}) });
  client.use(timeoutMiddleware(timeoutMs));
  return client;
};

export type ApiClient = ReturnType<typeof createApiClient>;

/** The one API client for the app (SCREENS.md 1.4.4). No retry wrapper exists anywhere. */
export const api = createApiClient();

export type RawResult = { kind: "response"; status: number; body: unknown } | { kind: "thrown"; error: unknown };
export type ErrorKind = "timeout" | "network" | "envelope" | "unparseable";
export type Outcome =
  | { state: "sent"; status: number }
  | { state: "rejected" | "failed"; status: number; code: ErrorCode; envelope: ErrorEnvelope }
  | { state: "unknown"; status: number | null; kind: ErrorKind; code: ErrorCode | null };

const REJECTED: Partial<Record<number, readonly ErrorCode[]>> = {
  422: ["VALIDATION_ERROR", "SAME_ACCOUNT", "CURRENCY_MISMATCH", "INSUFFICIENT_FUNDS"],
  404: ["ACCOUNT_NOT_FOUND"],
};

const FAILED: Partial<Record<number, readonly ErrorCode[]>> = {
  409: ["IDEMPOTENCY_CONFLICT"],
  503: ["DB_UNAVAILABLE", "UPSTREAM_UNAVAILABLE"],
};

const errorName = (error: unknown): string =>
  typeof error === "object" && error !== null && "name" in error && typeof error.name === "string" ? error.name : "";

export const isErrorEnvelope = (body: unknown): body is ErrorEnvelope => {
  if (typeof body !== "object" || body === null || !("error" in body)) return false;
  const inner: unknown = body.error;
  if (typeof inner !== "object" || inner === null) return false;
  const fields = inner as Record<string, unknown>;
  return (
    typeof fields.code === "string" &&
    (ERROR_CODES as readonly string[]).includes(fields.code) &&
    typeof fields.message === "string" &&
    typeof fields.retryable === "boolean" &&
    typeof fields.request_id === "string"
  );
};

/**
 * Turns any result into an outcome state (SCREENS.md 2.2). Identical in dev and prod.
 * Critical: a missing or unreadable response is "unknown", never "failed". The connection
 * can drop after the server committed, so no response never means no money moved.
 */
export const classify = (result: RawResult): Outcome => {
  if (result.kind === "thrown") {
    const name = errorName(result.error);
    const kind: ErrorKind =
      name === "TimeoutError" || name === "AbortError" ? "timeout" : name === "SyntaxError" ? "unparseable" : "network";
    return { state: "unknown", status: null, kind, code: null };
  }
  const { status, body } = result;
  if (status === 200 || status === 201) {
    // A success status with no JSON object behind it is not proof the money moved.
    return typeof body === "object" && body !== null
      ? { state: "sent", status }
      : { state: "unknown", status, kind: "unparseable", code: null };
  }
  if (!isErrorEnvelope(body)) return { state: "unknown", status, kind: "unparseable", code: null };
  const code = body.error.code;
  if (REJECTED[status]?.includes(code)) return { state: "rejected", status, code, envelope: body };
  if (FAILED[status]?.includes(code)) return { state: "failed", status, code, envelope: body };
  return { state: "unknown", status, kind: "envelope", code };
};

export type RequestDebug = {
  method: string;
  path: string;
  status: number | null;
  kind: ErrorKind | null;
  code: ErrorCode | null;
  requestId: string | null;
  transactionId: string | null;
  elapsedMs: number;
  startedAtUtc: string;
};

type FetchResult<T> = { data?: T; error?: unknown; response: Response };

/** SCREENS.md 2.3: every request is logged with console.groupCollapsed in debug mode. */
export const logRequest = (debug: RequestDebug, enabled: boolean = flags.debug): void => {
  if (!enabled) return;
  console.groupCollapsed(`[api] ${debug.method} ${debug.path} ${debug.status ?? "no response"} (${debug.elapsedMs} ms)`);
  console.log("[api]", debug);
  console.groupEnd();
};

/** Runs one request, classifies it and records the debug fields of SCREENS.md 2.3. */
export const runRequest = async <T>(
  meta: { method: string; path: string; transactionId?: string },
  call: () => Promise<FetchResult<T>>,
): Promise<{ outcome: Outcome; data: T | undefined; debug: RequestDebug }> => {
  const startedAt = new Date();
  const start = performance.now();
  let raw: RawResult;
  let data: T | undefined;
  try {
    const result = await call();
    data = result.data;
    raw = { kind: "response", status: result.response.status, body: result.error ?? result.data };
  } catch (error) {
    raw = { kind: "thrown", error };
  }
  const outcome = classify(raw);
  const debug: RequestDebug = {
    method: meta.method,
    path: meta.path,
    status: outcome.status,
    kind: outcome.state === "unknown" ? outcome.kind : outcome.state === "sent" ? null : "envelope",
    code: outcome.state === "sent" ? null : outcome.code,
    requestId: raw.kind === "response" && isErrorEnvelope(raw.body) ? raw.body.error.request_id : null,
    transactionId: meta.transactionId ?? null,
    elapsedMs: Math.round(performance.now() - start),
    startedAtUtc: startedAt.toISOString(),
  };
  logRequest(debug);
  return { outcome, data: outcome.state === "sent" ? data : undefined, debug };
};
