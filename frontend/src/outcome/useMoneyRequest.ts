import { useReducer, useRef } from "react";
import { useApi } from "../app/ApiContext";
import { useFrozen } from "../app/runStatus";
import { runCheck, type Outcome, type RequestDebug, type Transaction } from "../lib/api";
import { initialOutcome, outcomeReducer, type OutcomeEvent, type OutcomeState } from "./machine";
import { CARRIED_CONFLICT, CARRIED_CONFLICT_TITLE, failureFor, NOT_SENT_MESSAGE, rejectionFor, STILL_UNREACHABLE, UNKNOWN_MESSAGE, type MoneyKind } from "./messages";
import { removeAttempt, upsertAttempt, type SessionAttempt } from "./sessionAttempts";

export type RunResult<T> = { outcome: Outcome; data: T | undefined; debug: RequestDebug };
export type AttemptDetails = Pick<SessionAttempt, "amount" | "counterpartyName" | "counterpartyId" | "reference">;

export type MoneyRequestConfig<D, T, S> = {
  kind: MoneyKind;
  accountId: string;
  submit: (draft: D, id: string) => Promise<RunResult<T>>;
  toSent: (draft: D, data: T) => S;
  fromTransaction: (draft: D, transaction: Transaction) => S;
  describe: (draft: D) => AttemptDetails;
  onSent: (sent: S) => void;
  /** Read once on mount: the ID of a Not sent attempt this form resends (CC-049). */
  carriedId?: string | null;
};

/** Debug fields for the one case with no request record: submit itself threw (a bug). */
const localDebug = (id: string): RequestDebug => ({
  method: "POST",
  path: "(not sent by the client)",
  status: null,
  kind: "network",
  code: null,
  requestId: null,
  transactionId: id,
  elapsedMs: 0,
  startedAtUtc: new Date().toISOString(),
});

/**
 * The outcome state machine for /send and /topup (SCREENS.md 2), plus the session list (2.4).
 * Critical: anything that is not a clear success, rejection or failure ends in unknown.
 */
export const useMoneyRequest = <D, T, S>(config: MoneyRequestConfig<D, T, S>) => {
  const api = useApi();
  const frozen = useFrozen();
  const [state, dispatch] = useReducer(
    (current: OutcomeState<D, S>, event: OutcomeEvent<D, S>) => outcomeReducer(current, event),
    undefined,
    () => initialOutcome<D, S>(config.carriedId ?? null),
  );
  // Blocks a second request while one is in flight (double click, Enter plus click).
  const inFlight = useRef(false);
  const { kind, accountId } = config;

  const remember = (draft: D, id: string, attemptState: SessionAttempt["state"], message: string) =>
    upsertAttempt(accountId, { ...config.describe(draft), id, kind, state: attemptState, message, at: new Date().toISOString() });

  const send = async (): Promise<void> => {
    if (state.status !== "reviewing" || inFlight.current || frozen) return;
    inFlight.current = true;
    const { draft, id, carriedId } = state;
    dispatch({ type: "submit" });
    try {
      const { outcome, data, debug } = await config.submit(draft, id);
      if (outcome.state === "sent" && data !== undefined) {
        const sent = config.toSent(draft, data);
        dispatch({ type: "sent", sent });
        removeAttempt(accountId, id);
        config.onSent(sent);
      } else if (outcome.state === "rejected") {
        dispatch({ type: "rejected", rejection: rejectionFor(kind, outcome.code), debug });
      } else if (outcome.state === "failed") {
        if (outcome.code === "IDEMPOTENCY_CONFLICT" && carriedId !== null) {
          // CC-061: the earlier attempt with this ID probably committed, so money moved: unknown, not failed.
          dispatch({ type: "unknown", debug, title: CARRIED_CONFLICT_TITLE, message: CARRIED_CONFLICT[kind] });
          remember(draft, id, "unknown", CARRIED_CONFLICT[kind]);
        } else {
          const failure = failureFor(kind, outcome.code);
          dispatch({ type: "failed", failure, debug });
          remember(draft, id, "failed", `${failure.title}. ${failure.message}`);
        }
      } else {
        dispatch({ type: "unknown", debug });
        remember(draft, id, "unknown", UNKNOWN_MESSAGE);
      }
    } catch (error) {
      // runRequest never throws, so this is a bug in the caller. Money may still have moved.
      console.error("The request handler failed; treating the outcome as unknown", error);
      dispatch({ type: "unknown", debug: localDebug(id) });
      remember(draft, id, "unknown", UNKNOWN_MESSAGE);
    } finally {
      inFlight.current = false;
    }
  };

  const check = async (): Promise<void> => {
    if (state.status !== "unknown" || inFlight.current || frozen) return;
    inFlight.current = true;
    const { draft, id } = state;
    dispatch({ type: "check" });
    try {
      const { outcome, transaction, debug } = await runCheck(api, id);
      if (outcome.state === "sent" && transaction) {
        const sent = config.fromTransaction(draft, transaction);
        dispatch({ type: "check_sent", sent });
        removeAttempt(accountId, id);
        config.onSent(sent);
      } else if (outcome.state === "not_sent") {
        dispatch({ type: "check_not_sent" });
        remember(draft, id, "not_sent", NOT_SENT_MESSAGE[kind]);
      } else {
        dispatch({ type: "check_unknown", debug });
        remember(draft, id, "unknown", STILL_UNREACHABLE);
      }
    } catch (error) {
      console.error("Check status failed unexpectedly; the outcome stays unknown", error);
      dispatch({ type: "check_unknown", debug: localDebug(id) });
    } finally {
      inFlight.current = false;
    }
  };

  return {
    state,
    review: (draft: D) => dispatch({ type: "review", draft, newId: crypto.randomUUID() }),
    back: () => dispatch({ type: "back" }),
    edit: () => dispatch({ type: "edit" }),
    reset: () => dispatch({ type: "reset" }),
    send,
    check,
  };
};
