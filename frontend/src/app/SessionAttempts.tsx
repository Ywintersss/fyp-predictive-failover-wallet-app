import { useQueryClient } from "@tanstack/react-query";
import { useId, useState } from "react";
import { useNavigate } from "react-router";
import { Button } from "../components/actions/Button";
import { IdText } from "../components/data/IdText";
import { StatusBadge } from "../components/data/StatusBadge";
import { Timestamp } from "../components/data/Timestamp";
import { useToast } from "../components/feedback/Toast";
import { runCheck } from "../lib/api";
import { formatMoney } from "../lib/money";
import { NOT_SENT_MESSAGE, STILL_UNREACHABLE } from "../outcome/messages";
import { removeAttempt, upsertAttempt, useSessionAttempts, type SessionAttempt } from "../outcome/sessionAttempts";
import { useApi } from "./ApiContext";
import { invalidateAccountReads } from "./queries";
import type { ResendState } from "./resend";
import { useFreezeReason } from "./runStatus";

const describe = (attempt: SessionAttempt): string =>
  attempt.kind === "topup" ? "Top-up" : `Transfer to ${attempt.counterpartyName ?? "an account that could not be checked"}`;

/**
 * "This session" (SCREENS.md 2.4): failed and unknown attempts, kept across reloads. An
 * unknown attempt keeps its Check status; a check that finds it moves it into the history.
 */
export const SessionAttempts = ({ accountId }: { accountId: string }) => {
  const api = useApi();
  const queryClient = useQueryClient();
  const toast = useToast();
  const freezeReason = useFreezeReason();
  const attempts = useSessionAttempts(accountId);
  const headingId = useId();
  const [checking, setChecking] = useState<string | null>(null);
  const navigate = useNavigate();

  if (attempts.length === 0) return null;

  const check = async (attempt: SessionAttempt) => {
    if (freezeReason !== null || checking !== null) return;
    setChecking(attempt.id);
    try {
      const { outcome } = await runCheck(api, attempt.id);
      if (outcome.state === "sent") {
        removeAttempt(accountId, attempt.id);
        void invalidateAccountReads(queryClient, accountId);
        toast.show(`${attempt.kind === "topup" ? "Top-up" : "Transfer"} found. It is in your history now.`);
      } else if (outcome.state === "not_sent") {
        upsertAttempt(accountId, { ...attempt, state: "not_sent", message: NOT_SENT_MESSAGE[attempt.kind] });
      } else {
        upsertAttempt(accountId, { ...attempt, message: STILL_UNREACHABLE });
      }
    } catch (error) {
      console.error("Check status failed unexpectedly; the attempt stays unknown", error);
      upsertAttempt(accountId, { ...attempt, message: STILL_UNREACHABLE });
    } finally {
      setChecking(null);
    }
  };

  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-sm">
      <h2 id={headingId} className="text-label-lg text-fg">
        This session
      </h2>
      <ul className="flex flex-col divide-y divide-border rounded-lg border border-border bg-surface">
        {attempts.map((attempt) => (
          <li key={attempt.id} className="flex flex-col gap-xs p-md">
            <div className="flex flex-wrap items-center justify-between gap-sm">
              <span className="flex flex-wrap items-center gap-sm">
                <StatusBadge kind={attempt.state} />
                <span className="text-label-lg text-fg">{describe(attempt)}</span>
              </span>
              <span className="text-label-lg tabular-nums text-fg">{formatMoney(attempt.amount)}</span>
            </div>
            <p className="text-body-md text-fg">{attempt.message}</p>
            <p className="flex flex-wrap items-center gap-xs text-body-sm text-fg-muted">
              <Timestamp iso={attempt.at} />
              <IdText id={attempt.id} name="Transaction ID" />
            </p>
            {attempt.state === "unknown" ? (
              <div>
                <Button
                  variant="secondary"
                  size="sm"
                  loading={checking === attempt.id}
                  disabled={freezeReason !== null}
                  disabledReason={freezeReason ?? undefined}
                  onClick={() => void check(attempt)}
                >
                  Check status
                </Button>
              </div>
            ) : null}
            {attempt.state === "not_sent" ? (
              <div>
                {/* Reopens the form with this attempt's ID carried, so a late first commit cannot pay twice (CC-049). */}
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    const state: ResendState = { resendId: attempt.id };
                    void navigate(attempt.kind === "topup" ? "/topup" : "/send", { state });
                  }}
                >
                  {attempt.kind === "topup" ? "Top up again" : "Send again"}
                </Button>
              </div>
            ) : null}
          </li>
        ))}
      </ul>
    </section>
  );
};
