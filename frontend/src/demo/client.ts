import { classify, isErrorEnvelope, logRequest, type ApiClient, type ErrorCode, type ErrorKind, type RawResult, type RequestDebug } from "../lib/api";
import { runRead } from "../lib/reads";
import { alertFor, type DemoAlert } from "./alerts";
import type { DemoStartRequest, DemoStatus, LiveFeed } from "./types";

/**
 * Client for the demo routes X1 to X6 (SCREENS 1.1). It reuses the app's one openapi-fetch
 * client, so the 5 s timeout and the no-retry rule apply unchanged (SCREENS 1.4 item 5).
 * Critical: the key goes only into the X-Demo-Key header of X3 to X6. It is never part of a
 * path, a debug record or a log line (SCREENS 1.4 item 6).
 */

/** X1: the run status. Throws ReadError on any failure. */
export const readDemoStatus = (api: ApiClient): Promise<DemoStatus> =>
  runRead({ method: "GET", path: "/api/demo/status" }, () => api.GET("/api/demo/status"));

/** X2: the live feed. after_s is omitted while the page holds no second (SCREENS 1.5). */
export const readDemoLive = (api: ApiClient, afterS: number | null): Promise<LiveFeed> =>
  afterS === null
    ? runRead({ method: "GET", path: "/api/demo/live" }, () => api.GET("/api/demo/live"))
    : runRead({ method: "GET", path: `/api/demo/live?after_s=${afterS}` }, () => api.GET("/api/demo/live", { params: { query: { after_s: afterS } } }));

const keyHeader = (key: string) => ({ header: { "X-Demo-Key": key } });

type FetchResult = { data?: unknown; error?: unknown; response: Response };
type Executed = { raw: RawResult; debug: RequestDebug };

/** Runs one keyed request once, never throws, and records SCREENS 2.3's debug fields (no headers). */
const execute = async (method: string, path: string, call: () => Promise<FetchResult>): Promise<Executed> => {
  const startedAt = new Date();
  const start = performance.now();
  let raw: RawResult;
  try {
    const result = await call();
    raw = { kind: "response", status: result.response.status, body: result.error ?? result.data };
  } catch (error) {
    raw = { kind: "thrown", error };
  }
  let kind: ErrorKind | null = null;
  let code: ErrorCode | null = null;
  let requestId: string | null = null;
  if (raw.kind === "thrown") {
    const outcome = classify(raw);
    kind = outcome.state === "unknown" ? outcome.kind : "network";
  } else if (isErrorEnvelope(raw.body)) {
    kind = "envelope";
    code = raw.body.error.code;
    requestId = raw.body.error.request_id;
  } else if (raw.status >= 300) {
    kind = "unparseable";
  }
  const debug: RequestDebug = {
    method,
    path,
    status: raw.kind === "response" ? raw.status : null,
    kind,
    code,
    requestId,
    transactionId: null,
    elapsedMs: Math.round(performance.now() - start),
    startedAtUtc: startedAt.toISOString(),
  };
  logRequest(debug);
  return { raw, debug };
};

export type KeyCheckResult = "accepted" | "rejected" | "rate_limited" | "no_answer";

/** X3: 204 accepted, 401 rejected, 429 locked out; anything else is no answer. */
export const checkDemoKey = async (api: ApiClient, key: string): Promise<{ result: KeyCheckResult; debug: RequestDebug }> => {
  const { raw, debug } = await execute("GET", "/api/demo/auth", () => api.GET("/api/demo/auth", { params: keyHeader(key) }));
  if (raw.kind === "thrown") return { result: "no_answer", debug };
  if (raw.status === 204) return { result: "accepted", debug };
  const code = isErrorEnvelope(raw.body) ? raw.body.error.code : null;
  if (raw.status === 401 && code === "DEMO_BAD_KEY") return { result: "rejected", debug };
  if (raw.status === 429 && code === "DEMO_RATE_LIMITED") return { result: "rate_limited", debug };
  return { result: "no_answer", debug };
};

export type DemoCommand = { kind: "start"; body: DemoStartRequest } | { kind: "fault" } | { kind: "abort" };

export type CommandResult =
  | { ok: true; status: DemoStatus; debug: RequestDebug }
  | { ok: false; alert: DemoAlert; keyRejected: boolean; debug: RequestDebug };

const COMMAND_PATHS = { start: "/api/demo/runs", fault: "/api/demo/runs/current/fault", abort: "/api/demo/runs/current/abort" } as const;

/** A 202 body counts only if it looks like a DemoStatus; anything else is no answer. */
const isDemoStatus = (body: unknown): body is DemoStatus =>
  typeof body === "object" && body !== null && "phase" in body && typeof body.phase === "string" && "milestones" in body && Array.isArray(body.milestones);

/**
 * X4 to X6, sent exactly once. A timed-out POST may still have reached the server, so nothing
 * here or in the page repeats it (SCREENS 1.4 item 5); the next X1 poll shows what happened.
 */
export const sendDemoCommand = async (api: ApiClient, command: DemoCommand, key: string): Promise<CommandResult> => {
  const path = COMMAND_PATHS[command.kind];
  const { raw, debug } = await execute("POST", path, () => {
    switch (command.kind) {
      case "start":
        return api.POST("/api/demo/runs", { params: keyHeader(key), body: command.body });
      case "fault":
        return api.POST("/api/demo/runs/current/fault", { params: keyHeader(key) });
      case "abort":
        return api.POST("/api/demo/runs/current/abort", { params: keyHeader(key) });
    }
  });
  if (raw.kind === "response" && raw.status === 202 && isDemoStatus(raw.body)) return { ok: true, status: raw.body, debug };
  const keyRejected = raw.kind === "response" && raw.status === 401 && isErrorEnvelope(raw.body) && raw.body.error.code === "DEMO_BAD_KEY";
  return { ok: false, alert: alertFor(raw), keyRejected, debug };
};
