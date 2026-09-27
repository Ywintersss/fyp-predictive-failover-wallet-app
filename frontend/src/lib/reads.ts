import { classify, isErrorEnvelope, logRequest, type ErrorCode, type ErrorKind, type RequestDebug } from "./api";

type FetchResult<T> = { data?: T; error?: unknown; response: Response };

/** A failed read. The debug fields match SCREENS.md 2.3 so the UI can show them. */
export class ReadError extends Error {
  readonly debug: RequestDebug;
  constructor(debug: RequestDebug) {
    super(`${debug.method} ${debug.path} failed: ${debug.status ?? "no response"} (${debug.kind ?? "unknown"})`);
    this.name = "ReadError";
    this.debug = debug;
  }
  get status(): number | null {
    return this.debug.status;
  }
  get kind(): ErrorKind | null {
    return this.debug.kind;
  }
  get code(): ErrorCode | null {
    return this.debug.code;
  }
}

/** Runs one read through the shared client, logs it in debug mode and throws ReadError on failure. */
export const runRead = async <T>(meta: { method: string; path: string }, call: () => Promise<FetchResult<T>>): Promise<T> => {
  const startedAt = new Date();
  const start = performance.now();
  const debugFor = (status: number | null, kind: ErrorKind | null, code: ErrorCode | null, requestId: string | null): RequestDebug => ({
    method: meta.method,
    path: meta.path,
    status,
    kind,
    code,
    requestId,
    transactionId: null,
    elapsedMs: Math.round(performance.now() - start),
    startedAtUtc: startedAt.toISOString(),
  });

  let result: FetchResult<T>;
  try {
    result = await call();
  } catch (error) {
    const outcome = classify({ kind: "thrown", error });
    const debug = debugFor(null, outcome.state === "unknown" ? outcome.kind : "network", null, null);
    logRequest(debug);
    throw new ReadError(debug);
  }

  const { data, error, response } = result;
  if (response.ok && data !== undefined) {
    logRequest(debugFor(response.status, null, null, null));
    return data;
  }
  const envelope = isErrorEnvelope(error) ? error : null;
  const debug = debugFor(response.status, envelope ? "envelope" : "unparseable", envelope?.error.code ?? null, envelope?.error.request_id ?? null);
  logRequest(debug);
  throw new ReadError(debug);
};

/** SCREENS.md 3: the connection-lost banner shows after a read fails with a timeout, network error or 503. */
export const isConnectionFailure = (error: unknown): boolean =>
  error instanceof ReadError && (error.kind === "timeout" || error.kind === "network" || error.status === 503);
