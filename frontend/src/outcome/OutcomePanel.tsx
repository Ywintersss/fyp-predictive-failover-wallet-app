import { useEffect, useRef, type ReactNode } from "react";
import { useFreezeReason } from "../app/runStatus";
import { Button } from "../components/actions/Button";
import { IdText } from "../components/data/IdText";
import { DebugDetails } from "../components/failover/DebugDetails";
import { UnknownOutcome } from "../components/failover/UnknownOutcome";
import { focusAlertTitle, InlineAlert } from "../components/feedback/InlineAlert";
import type { RequestDebug } from "../lib/api";
import type { OutcomeState } from "./machine";
import { NOT_SENT_MESSAGE, type MoneyKind, type Rejection } from "./messages";

const START_NEW: Record<MoneyKind, string> = { transfer: "Start a new transfer", topup: "Start a new top-up" };
const SEND_AGAIN: Record<MoneyKind, string> = { transfer: "Send again", topup: "Top up again" };

/** Prod shows the transaction ID with a copy button, so a report can be matched to server logs (SCREENS.md 2.3). */
const TransactionIdLine = ({ id }: { id: string }) => (
  <p className="mt-xs flex flex-wrap items-center gap-xs text-body-sm text-fg-muted">
    Transaction ID <IdText id={id} name="Transaction ID" />
  </p>
);

export type OutcomePanelProps<D, S> = {
  kind: MoneyKind;
  state: OutcomeState<D, S>;
  onCheck: () => void;
  onReset: () => void;
  onSendAgain: () => void;
  renderSent: (sent: S, id: string) => ReactNode;
};

/** The outcome shown on the page after the review dialog closes (SCREENS.md 2.2). */
export const OutcomePanel = <D, S>({ kind, state, onCheck, onReset, onSendAgain, renderSent }: OutcomePanelProps<D, S>) => {
  const freezeReason = useFreezeReason();
  const panelRef = useRef<HTMLDivElement>(null);
  // CC-067: the form (and the focused control) is gone, so focus lands on the outcome heading.
  // While a check runs, focus stays on the Check status button.
  useEffect(() => {
    if (state.status !== "checking") focusAlertTitle(panelRef.current);
  }, [state.status]);
  return <div ref={panelRef}>{panelContent({ kind, state, onCheck, onReset, onSendAgain, renderSent, freezeReason })}</div>;
};

const panelContent = <D, S>({
  kind,
  state,
  onCheck,
  onReset,
  onSendAgain,
  renderSent,
  freezeReason,
}: OutcomePanelProps<D, S> & { freezeReason: string | null }): ReactNode => {
  switch (state.status) {
    case "sent":
      return <>{renderSent(state.sent, state.id)}</>;
    case "failed":
      return (
        <div className="flex flex-col gap-sm">
          <InlineAlert
            variant="danger"
            title={state.failure.title}
            announce
            actions={
              <Button variant="secondary" onClick={onReset}>
                {START_NEW[kind]}
              </Button>
            }
          >
            <p>{state.failure.message}</p>
            <TransactionIdLine id={state.id} />
          </InlineAlert>
          <DebugDetails debug={state.debug} />
        </div>
      );
    case "unknown":
    case "checking":
      return (
        <UnknownOutcome
          transactionId={state.id}
          onCheckStatus={onCheck}
          checking={state.status === "checking"}
          title={state.title ?? undefined}
          message={state.message ?? undefined}
          disabledReason={freezeReason ?? undefined}
          detail={<DebugDetails debug={state.debug} />}
        />
      );
    case "not_sent":
      return (
        <InlineAlert
          variant="info"
          title="Not sent"
          announce
          actions={
            <>
              <Button onClick={onSendAgain} disabled={freezeReason !== null} disabledReason={freezeReason ?? undefined}>
                {SEND_AGAIN[kind]}
              </Button>
              <Button variant="secondary" onClick={onReset}>
                Edit details
              </Button>
            </>
          }
        >
          <p>{NOT_SENT_MESSAGE[kind]}</p>
          <TransactionIdLine id={state.id} />
        </InlineAlert>
      );
    default:
      return null;
  }
};

/** Under the form after a rejection: a form-level message when no field fits, and the debug block. */
export const RejectedNote = ({ rejection, debug }: { rejection: Rejection; debug: RequestDebug }) => (
  <div className="flex flex-col gap-sm">
    {rejection.field === null ? <InlineAlert variant="danger" title="Not sent" announce>{rejection.message}</InlineAlert> : null}
    <DebugDetails debug={debug} />
  </div>
);
