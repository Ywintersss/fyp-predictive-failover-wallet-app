import type { ReactNode } from "react";
import { Button } from "../actions/Button";
import { IdText } from "../data/IdText";
import { InlineAlert } from "../feedback/InlineAlert";

export type UnknownOutcomeProps = {
  transactionId: string;
  onCheckStatus: () => void;
  checking?: boolean;
  message?: string;
  /** Debug block slot (SCREENS.md 2.3), filled in Phase C. */
  detail?: ReactNode;
};

const DEFAULT_MESSAGE = "The request timed out, so money may or may not have moved. Check status before sending again.";

/**
 * Warning alert with "Check status" as the primary action (DESIGN.md 10.7).
 * Critical: never offers "Send again" until a check has run.
 */
export const UnknownOutcome = ({ transactionId, onCheckStatus, checking = false, message = DEFAULT_MESSAGE, detail }: UnknownOutcomeProps) => (
  <div className="flex flex-col gap-sm">
    <InlineAlert
      variant="warning"
      title="Status unknown"
      announce
      actions={
        <Button loading={checking} onClick={onCheckStatus}>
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
