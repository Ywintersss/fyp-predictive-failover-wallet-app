import { Fragment, type ReactNode } from "react";
import { Navigate } from "react-router";
import { useActiveAccount } from "./activeAccount";

export type NeedsAccountState = { needsAccount: true };

export const isNeedsAccountState = (state: unknown): state is NeedsAccountState =>
  typeof state === "object" && state !== null && "needsAccount" in state && state.needsAccount === true;

/**
 * SCREENS.md 1.8.3: without an active account, go to /accounts/new with a note. Keying by the
 * account ID resets page state (forms, cursors, outcomes) when the user switches accounts.
 */
export const RequireAccount = ({ children }: { children: ReactNode }) => {
  const { accountId } = useActiveAccount();
  if (accountId === null) {
    const state: NeedsAccountState = { needsAccount: true };
    return <Navigate to="/accounts/new" replace state={state} />;
  }
  return <Fragment key={accountId}>{children}</Fragment>;
};
