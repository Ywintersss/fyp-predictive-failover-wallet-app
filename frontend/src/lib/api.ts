import createClient, { type Middleware } from "openapi-fetch";
import type { components, paths } from "../api/schema";
import { flags } from "../config";

/** Fixed UI request timeout (brief rule 3). The server's own limits are shorter. */
export const REQUEST_TIMEOUT_MS = 5000;

export type ErrorCode = components["schemas"]["ErrorCode"];
export type ErrorEnvelope = components["schemas"]["ErrorEnvelope"];
export type Transaction = components["schemas"]["Transaction"];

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
  "DEMO_BUSY",
  "DEMO_BAD_KEY",
  "DEMO_WRONG_PHASE",
  "DEMO_NOT_RUNNING",
  "DEMO_BLOCKED",
  "DEMO_RATE_LIMITED",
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
export type ErrorKind = "timeout" | "network" | "envelope" | "unparseable" | "id_mismatch";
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

const bodyId = (body: unknown): unknown => (typeof body === "object" && body !== null && "id" in body ? body.id : undefined);

/** UUIDs compare without case, so a server that returns uppercase still counts as a match (CC-050). */
const sameId = (returned: unknown, expected: string): boolean => typeof returned === "string" && returned.toLowerCase() === expected.toLowerCase();

/** The body's id as text for the debug block; null when the body has none. */
const returnedIdOf = (body: unknown): string | null => {
  const id = bodyId(body);
  return id === undefined || id === null ? null : String(id);
};

/**
 * Turns any result into an outcome state (SCREENS.md 2.2). Identical in dev and prod.
 * Critical: a missing or unreadable response is "unknown", never "failed". The connection
 * can drop after the server committed, so no response never means no money moved. With
 * expectedId, a success body for a different ID is not proof either (CC-045).
 */
export const classify = (result: RawResult, options: { expectedId?: string } = {}): Outcome => {
  if (result.kind === "thrown") {
    const name = errorName(result.error);
    const kind: ErrorKind =
      name === "TimeoutError" || name === "AbortError" ? "timeout" : name === "SyntaxError" ? "unparseable" : "network";
    return { state: "unknown", status: null, kind, code: null };
  }
  const { status, body } = result;
  if (status === 200 || status === 201) {
    if (typeof body !== "object" || body === null) return { state: "unknown", status, kind: "unparseable", code: null };
    if (options.expectedId !== undefined && !sameId(bodyId(body), options.expectedId)) return { state: "unknown", status, kind: "id_mismatch", code: null };
    return { state: "sent", status };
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
  /** Only on id_mismatch: the id the success body carried, next to transactionId (CC-050). */
  returnedId?: string | null;
  elapsedMs: number;
  startedAtUtc: string;
};

/** SCREENS.md 2.3: every request is logged with console.groupCollapsed in debug mode. */
export const logRequest = (debug: RequestDebug, enabled: boolean = flags.debug): void => {
  if (!enabled) return;
  console.groupCollapsed(`[api] ${debug.method} ${debug.path} ${debug.status ?? "no response"} (${debug.elapsedMs} ms)`);
  console.log("[api]", debug);
  console.groupEnd();
};

type FetchResult<T> = { data?: T; error?: unknown; response: Response };
type Execution<T> = { raw: RawResult; data: T | undefined; startedAt: Date; start: number };
type RequestMeta = { method: string; path: string; transactionId?: string; expectedId?: string };

/** Runs a call once and captures the raw result. Never throws. */
const execute = async <T>(call: () => Promise<FetchResult<T>>): Promise<Execution<T>> => {
  const startedAt = new Date();
  const start = performance.now();
  try {
    const result = await call();
    return { raw: { kind: "response", status: result.response.status, body: result.error ?? result.data }, data: result.data, startedAt, start };
  } catch (error) {
    return { raw: { kind: "thrown", error }, data: undefined, startedAt, start };
  }
};

const debugFor = <T>(meta: RequestMeta, run: Execution<T>, status: number | null, kind: ErrorKind | null, code: ErrorCode | null): RequestDebug => ({
  method: meta.method,
  path: meta.path,
  status,
  kind,
  code,
  requestId: run.raw.kind === "response" && isErrorEnvelope(run.raw.body) ? run.raw.body.error.request_id : null,
  transactionId: meta.transactionId ?? null,
  ...(kind === "id_mismatch" && run.raw.kind === "response" ? { returnedId: returnedIdOf(run.raw.body) } : {}),
  elapsedMs: Math.round(performance.now() - run.start),
  startedAtUtc: run.startedAt.toISOString(),
});

/** Runs one write, classifies it and records the debug fields of SCREENS.md 2.3. */
export const runRequest = async <T>(
  meta: RequestMeta,
  call: () => Promise<FetchResult<T>>,
): Promise<{ outcome: Outcome; data: T | undefined; debug: RequestDebug }> => {
  const run = await execute(call);
  const outcome = classify(run.raw, { expectedId: meta.expectedId });
  const debug = debugFor(
    meta,
    run,
    outcome.status,
    outcome.state === "unknown" ? outcome.kind : outcome.state === "sent" ? null : "envelope",
    outcome.state === "sent" ? null : outcome.code,
  );
  logRequest(debug);
  return { outcome, data: outcome.state === "sent" ? run.data : undefined, debug };
};

export type CheckOutcome = { state: "sent" } | { state: "not_sent" } | { state: "unknown"; status: number | null; kind: ErrorKind; code: ErrorCode | null };

/**
 * "Check status" (SCREENS.md 2.1): T3 on the primary. Only a 404 TRANSACTION_NOT_FOUND means
 * not sent; only a 200 for this exact ID means sent. Everything else stays unknown.
 */
export const classifyCheck = (result: RawResult, id: string): CheckOutcome => {
  if (result.kind === "thrown") {
    const outcome = classify(result);
    return outcome.state === "unknown" ? outcome : { state: "unknown", status: null, kind: "network", code: null };
  }
  const { status, body } = result;
  if (status === 200) {
    if (typeof body === "object" && body !== null && sameId(bodyId(body), id)) return { state: "sent" };
    return { state: "unknown", status, kind: typeof body === "object" && body !== null ? "id_mismatch" : "unparseable", code: null };
  }
  if (!isErrorEnvelope(body)) return { state: "unknown", status, kind: "unparseable", code: null };
  if (status === 404 && body.error.code === "TRANSACTION_NOT_FOUND") return { state: "not_sent" };
  return { state: "unknown", status, kind: "envelope", code: body.error.code };
};

/** Runs the T3 check once. Manual only: nothing polls T3 (SCREENS.md 2.1.5). */
export const runCheck = async (
  client: ApiClient,
  id: string,
): Promise<{ outcome: CheckOutcome; transaction: Transaction | undefined; debug: RequestDebug }> => {
  const meta: RequestMeta = { method: "GET", path: `/api/transactions/${id}`, transactionId: id };
  const run = await execute(() => client.GET("/api/transactions/{transaction_id}", { params: { path: { transaction_id: id } } }));
  const outcome = classifyCheck(run.raw, id);
  const status = run.raw.kind === "response" ? run.raw.status : null;
  const debug = debugFor(meta, run, status, outcome.state === "unknown" ? outcome.kind : null, outcome.state === "unknown" ? outcome.code : null);
  logRequest(debug);
  return { outcome, transaction: outcome.state === "sent" ? run.data : undefined, debug };
};
