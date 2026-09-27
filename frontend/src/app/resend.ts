import { useState } from "react";
import { useLocation } from "react-router";
import type { MoneyKind } from "../outcome/messages";
import { readAttempts, type SessionAttempt } from "../outcome/sessionAttempts";

/** Router state from "Send again" in the session list (SCREENS.md 2.1.3, CC-049). */
export type ResendState = { resendId: string };

export const isResendState = (state: unknown): state is ResendState =>
  typeof state === "object" && state !== null && "resendId" in state && typeof state.resendId === "string";

/**
 * The Not sent attempt a form was opened to resend, read once on mount. Critical: its ID is
 * carried into the new attempt, so a late commit of the first one cannot pay twice. Only a
 * matching not_sent attempt in the session list counts; anything else starts a fresh form.
 */
export const useResendAttempt = (accountId: string, kind: MoneyKind): SessionAttempt | null => {
  const location = useLocation();
  const [attempt] = useState<SessionAttempt | null>(() => {
    if (!isResendState(location.state)) return null;
    const { resendId } = location.state;
    const found = readAttempts(accountId).find((item) => item.id === resendId && item.kind === kind && item.state === "not_sent");
    if (!found) console.warn("Send again: that attempt is no longer in the session list, so the form starts fresh");
    return found ?? null;
  });
  return attempt;
};
