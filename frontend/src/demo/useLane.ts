import { useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { useApi } from "../app/ApiContext";
import { invalidateAccountReads } from "../app/queries";
import { useFrozen } from "../app/runStatus";
import { runCheck, runRequest, type Outcome } from "../lib/api";
import { failureFor, NOT_SENT_MESSAGE, rejectionFor, STILL_UNREACHABLE, UNKNOWN_MESSAGE } from "../outcome/messages";
import { upsertLaneAttempt, type LaneAttempt, type LaneState } from "./laneStore";

/** SCREENS 2.2's classification, mapped to the lane's four badges (DESIGN 10.8). */
const fromOutcome = (outcome: Outcome): { state: LaneState; message: string | null } => {
  switch (outcome.state) {
    case "sent":
      return { state: "sent", message: null };
    case "rejected":
      return { state: "failed", message: rejectionFor("transfer", outcome.code).message };
    case "failed": {
      // Every press has a fresh ID, so a conflict is never on a carried ID: it is "failed".
      const failure = failureFor("transfer", outcome.code);
      return { state: "failed", message: `${failure.title}. ${failure.message}` };
    }
    case "unknown":
      return { state: "unknown", message: UNKNOWN_MESSAGE };
  }
};

export type LaneTarget = { fromId: string; toId: string; toLabel: string; amount: string };

/**
 * The lane's send and Check status, from the same pieces /send uses (runRequest, runCheck and
 * the outcome messages) but never useMoneyRequest, which writes to /activity's list.
 * Critical: one press is one T1 with a fresh UUIDv4, one at a time, never repeated.
 */
export const useLane = () => {
  const api = useApi();
  const queryClient = useQueryClient();
  // T1 and T3 stop during the read freeze (SCREENS 1.6); the card also disables them.
  const frozen = useFrozen();
  const inFlight = useRef(false);
  const [sending, setSending] = useState(false);
  const [checking, setChecking] = useState<ReadonlySet<string>>(new Set());

  const refreshBalance = (accountId: string) =>
    invalidateAccountReads(queryClient, accountId).catch((error: unknown) => console.error("Demo lane: balance refresh failed", error));

  const send = async (target: LaneTarget): Promise<void> => {
    if (inFlight.current || frozen) return;
    inFlight.current = true;
    setSending(true);
    const id = crypto.randomUUID();
    const at = new Date().toISOString();
    const base = { id, at, fromId: target.fromId, toId: target.toId, toLabel: target.toLabel, amount: target.amount };
    try {
      const { outcome, debug } = await runRequest({ method: "POST", path: "/api/transfers", transactionId: id, expectedId: id }, () =>
        api.POST("/api/transfers", { body: { id, from_account_id: target.fromId, to_account_id: target.toId, amount: target.amount, reference: null } }),
      );
      const result = fromOutcome(outcome);
      upsertLaneAttempt({ ...base, ...result, elapsedMs: debug.elapsedMs, debug: result.state === "sent" ? null : debug });
    } catch (error) {
      // runRequest never throws; if it does, money may still have moved: unknown.
      console.error("Demo lane: the send failed unexpectedly; the outcome is unknown", error);
      upsertLaneAttempt({ ...base, state: "unknown", message: UNKNOWN_MESSAGE, elapsedMs: 0, debug: null });
    } finally {
      inFlight.current = false;
      setSending(false);
      void refreshBalance(target.fromId);
    }
  };

  /** T3 on the primary, manual only (SCREENS 2.1). */
  const check = async (attempt: LaneAttempt): Promise<void> => {
    if (checking.has(attempt.id) || frozen) return;
    setChecking((current) => new Set(current).add(attempt.id));
    try {
      const { outcome, debug } = await runCheck(api, attempt.id);
      if (outcome.state === "sent") {
        upsertLaneAttempt({ ...attempt, state: "sent", message: null, debug: null });
        void refreshBalance(attempt.fromId);
      } else if (outcome.state === "not_sent") {
        upsertLaneAttempt({ ...attempt, state: "not_sent", message: NOT_SENT_MESSAGE.transfer, debug });
      } else {
        upsertLaneAttempt({ ...attempt, state: "unknown", message: STILL_UNREACHABLE, debug });
      }
    } catch (error) {
      console.error("Demo lane: Check status failed unexpectedly; the outcome stays unknown", error);
    } finally {
      setChecking((current) => {
        const next = new Set(current);
        next.delete(attempt.id);
        return next;
      });
    }
  };

  return { send, check, sending, checking };
};
