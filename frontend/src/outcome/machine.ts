import type { RequestDebug } from "../lib/api";
import { STILL_UNREACHABLE, type Failure, type Rejection } from "./messages";

/**
 * SCREENS.md 2.1, shared by /send and /topup:
 *   editing -> reviewing -> submitting -> sent | rejected | failed | unknown
 *   unknown -> checking -> sent | not_sent | unknown
 * A 409 on a carried ID enters unknown with its own title and message (CC-061).
 * carriedId: after "Not sent", every later attempt reuses that ID (CC-046).
 */
type Carried = { carriedId: string | null };
/** Unknown copy; null means the default. Kept while checking so the panel does not change. */
type Shown = { title: string | null; message: string | null };
export type OutcomeState<D, S> =
  | ({ status: "editing" } & Carried)
  | ({ status: "reviewing"; draft: D; id: string } & Carried)
  | ({ status: "submitting"; draft: D; id: string } & Carried)
  | ({ status: "sent"; draft: D; id: string; sent: S } & Carried)
  | ({ status: "rejected"; draft: D; id: string; rejection: Rejection; debug: RequestDebug } & Carried)
  | ({ status: "failed"; draft: D; id: string; failure: Failure; debug: RequestDebug } & Carried)
  | ({ status: "unknown"; draft: D; id: string; debug: RequestDebug } & Shown & Carried)
  | ({ status: "checking"; draft: D; id: string; debug: RequestDebug } & Shown & Carried)
  | ({ status: "not_sent"; draft: D; id: string } & Carried);

export type OutcomeEvent<D, S> =
  | { type: "review"; draft: D; newId: string }
  | { type: "back" }
  | { type: "submit" }
  | { type: "sent"; sent: S }
  | { type: "rejected"; rejection: Rejection; debug: RequestDebug }
  | { type: "failed"; failure: Failure; debug: RequestDebug }
  | { type: "unknown"; debug: RequestDebug; title?: string; message?: string }
  | { type: "check" }
  | { type: "check_sent"; sent: S }
  | { type: "check_not_sent" }
  | { type: "check_unknown"; debug: RequestDebug }
  | { type: "edit" }
  | { type: "reset" };

/** carriedId: a Not sent attempt reopened from the session list keeps its ID (CC-049). */
export const initialOutcome = <D, S>(carriedId: string | null = null): OutcomeState<D, S> => ({ status: "editing", carriedId });

/** Pure. An event that does not apply to the current state returns the same state object. */
export const outcomeReducer = <D, S>(state: OutcomeState<D, S>, event: OutcomeEvent<D, S>): OutcomeState<D, S> => {
  switch (event.type) {
    case "review":
      // The ID is generated when the dialog opens (SCREENS.md 2.1.1), unless one is carried.
      if (state.status === "editing" || state.status === "rejected") {
        return { status: "reviewing", draft: event.draft, id: state.carriedId ?? event.newId, carriedId: state.carriedId };
      }
      if (state.status === "not_sent") return { status: "reviewing", draft: event.draft, id: state.id, carriedId: state.id };
      return state;
    case "back":
      return state.status === "reviewing" ? { status: "editing", carriedId: state.carriedId } : state;
    case "submit":
      return state.status === "reviewing" ? { status: "submitting", draft: state.draft, id: state.id, carriedId: state.carriedId } : state;
    case "sent":
      return state.status === "submitting" ? { status: "sent", draft: state.draft, id: state.id, sent: event.sent, carriedId: null } : state;
    case "rejected":
      return state.status === "submitting"
        ? { status: "rejected", draft: state.draft, id: state.id, rejection: event.rejection, debug: event.debug, carriedId: state.carriedId }
        : state;
    case "failed":
      if (state.status !== "submitting") return state;
      // A 409 means this ID is already committed with another payload: carrying it is pointless.
      return {
        status: "failed",
        draft: state.draft,
        id: state.id,
        failure: event.failure,
        debug: event.debug,
        carriedId: event.failure.code === "IDEMPOTENCY_CONFLICT" ? null : state.carriedId,
      };
    case "unknown":
      return state.status === "submitting"
        ? {
            status: "unknown",
            draft: state.draft,
            id: state.id,
            debug: event.debug,
            title: event.title ?? null,
            message: event.message ?? null,
            carriedId: state.carriedId,
          }
        : state;
    case "check":
      return state.status === "unknown"
        ? { status: "checking", draft: state.draft, id: state.id, debug: state.debug, title: state.title, message: state.message, carriedId: state.carriedId }
        : state;
    case "check_sent":
      return state.status === "checking" ? { status: "sent", draft: state.draft, id: state.id, sent: event.sent, carriedId: null } : state;
    case "check_not_sent":
      return state.status === "checking" ? { status: "not_sent", draft: state.draft, id: state.id, carriedId: state.id } : state;
    case "check_unknown":
      return state.status === "checking"
        ? { status: "unknown", draft: state.draft, id: state.id, debug: event.debug, title: state.title, message: STILL_UNREACHABLE, carriedId: state.carriedId }
        : state;
    case "edit":
      return state.status === "rejected" ? { status: "editing", carriedId: state.carriedId } : state;
    case "reset":
      return state.status === "sent" || state.status === "failed" || state.status === "not_sent" ? { status: "editing", carriedId: state.carriedId } : state;
  }
};
