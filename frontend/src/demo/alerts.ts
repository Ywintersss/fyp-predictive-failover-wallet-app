import { isErrorEnvelope, type ErrorCode, type RawResult } from "../lib/api";

export type DemoAlert = { variant: "warning" | "danger"; title: string; detail: string | null };

/** SCREENS 4.10: a timeout, no response, any other status or code (a 422 too), or a body that is not the envelope. */
export const NO_ANSWER: DemoAlert = {
  variant: "warning",
  title: "No answer from the control API. Check the phase list before pressing again.",
  detail: null,
};

type Entry = { status: number; variant: DemoAlert["variant"]; title: string; withMessage: boolean };

/** SCREENS 4.10's alert table, keyed by code. The status must match too, or it is "any other status". */
const BY_CODE: Partial<Record<ErrorCode, Entry>> = {
  DEMO_BUSY: { status: 409, variant: "warning", title: "Another run is in progress. Wait for it to finish.", withMessage: false },
  DEMO_WRONG_PHASE: { status: 409, variant: "warning", title: "The fault can't be injected now.", withMessage: true },
  DEMO_NOT_RUNNING: { status: 409, variant: "warning", title: "There is no run to abort.", withMessage: false },
  DEMO_BLOCKED: { status: 503, variant: "danger", title: "The cluster needs manual recovery before the next run.", withMessage: true },
  DEMO_BAD_KEY: { status: 401, variant: "danger", title: "Key not accepted. Check it and try again.", withMessage: false },
  DEMO_RATE_LIMITED: { status: 429, variant: "warning", title: "Too many wrong keys. Controls unlock in a minute.", withMessage: false },
};

/** Decodes a failed X4 to X6 result into its inline alert. Anything not in the table is NO_ANSWER. */
export const alertFor = (result: RawResult): DemoAlert => {
  if (result.kind === "thrown" || !isErrorEnvelope(result.body)) return NO_ANSWER;
  const entry = BY_CODE[result.body.error.code];
  if (!entry || entry.status !== result.status) return NO_ANSWER;
  return { variant: entry.variant, title: entry.title, detail: entry.withMessage ? result.body.error.message : null };
};
