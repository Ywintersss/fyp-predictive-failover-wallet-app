import type { ReactNode } from "react";
import { Button } from "../actions/Button";
import { IdText } from "../data/IdText";
import { InlineAlert } from "../feedback/InlineAlert";

export type UnknownOutcomeProps = {
  transactionId: string;
  onCheckStatus: () => void;
  checking?: boolean;
  /** "Not sent" after a 409 on a carried ID (CC-061); the default otherwise. */
  title?: string;
  message?: string;
  /** Debug block slot (SCREENS.md 2.3), filled in Phase C. */
  detail?: ReactNode;
  /** Run lock: Check status is a request, so it waits for the run to end (SCREENS.md 1.6). */
  disabledReason?: string;
};

// Cause-neutral (CC-040 item 4): the outcome is unknown after a timeout, a dropped connection or an unreadable body alike.
const DEFAULT_MESSAGE = "The service didn't confirm this request, so money may or may not have moved. Check status before sending again.";

/**
 * Warning alert with "Check status" as the primary action (DESIGN.md 10.7).
 * Critical: never offers "Send again" until a check has run.
 */
export const UnknownOutcome = ({
  transactionId,
  onCheckStatus,
  checking = false,
  title = "Status unknown",
  message = DEFAULT_MESSAGE,
  detail,
  disabledReason,
}: UnknownOutcomeProps) => (
  <div className="flex flex-col gap-sm">
    <InlineAlert
      variant="warning"
      title={title}
      announce
      actions={
        <Button loading={checking} onClick={onCheckStatus} disabled={disabledReason !== undefined} disabledReason={disabledReason}>
          Check status
        </Button>
      }
    >
      <p>{message}</p>
      <p className="mt-xs flex flex-wrap items-center gap-xs text-body-sm text-fg-muted">
        Transaction ID <IdText id={transactionId} name="Transaction ID" />
      </p>
    </InlineAlert>
    {detail}
  </div>
);
