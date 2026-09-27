import { useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { Link } from "react-router";
import type { components } from "../api/schema";
import { useRequiredAccount } from "../app/activeAccount";
import { useApi } from "../app/ApiContext";
import { newBalanceAfter, useBalanceStore, useDisplayedBalance } from "../app/balances";
import { invalidateAccountReads } from "../app/queries";
import type { ReceiptLinkState } from "../app/receiptState";
import { RecipientField, type Recipient } from "../app/RecipientField";
import { useResendAttempt } from "../app/resend";
import { useFreezeReason } from "../app/runStatus";
import { Button, buttonClasses } from "../components/actions/Button";
import { DescriptionList } from "../components/data/DescriptionList";
import { IdText } from "../components/data/IdText";
import { Dialog } from "../components/disclosure/Dialog";
import { InlineAlert } from "../components/feedback/InlineAlert";
import { Spinner } from "../components/feedback/Spinner";
import { AmountInput } from "../components/forms/AmountInput";
import { Field } from "../components/forms/Field";
import { TextInput } from "../components/forms/TextInput";
import { PageHeader } from "../components/layout/PageHeader";
import { runRequest, type Transaction } from "../lib/api";
import { checkAmount, formatMoney } from "../lib/money";
import { rejectionFor, SENT_TITLE, type FieldName } from "../outcome/messages";
import { OutcomePanel, RejectedNote } from "../outcome/OutcomePanel";
import { useMoneyRequest } from "../outcome/useMoneyRequest";

type Transfer = components["schemas"]["Transfer"];
type TransferDraft = { recipient: Recipient; amount: string; reference: string | null };
type TransferSent = { receipt: Transaction; balanceAfter: string | null; updatedAt: string | null };
type Errors = Partial<Record<FieldName, string>>;

const FORM_STATES = new Set(["editing", "reviewing", "submitting", "rejected"]);

/** SCREENS.md 4.2: move money from the active account to another account. */
export const SendPage = () => {
  const api = useApi();
  const queryClient = useQueryClient();
  const balances = useBalanceStore();
  const { accountId, account } = useRequiredAccount();
  const shown = useDisplayedBalance(accountId);
  const freezeReason = useFreezeReason();
  // "Send again" from the session list: prefill and carry that attempt's ID (CC-049).
  const resend = useResendAttempt(accountId, "transfer");
  const [recipient, setRecipient] = useState<Recipient | null>(() =>
    resend?.counterpartyId ? { id: resend.counterpartyId, name: resend.counterpartyName } : null,
  );
  const [amount, setAmount] = useState(resend?.amount ?? "");
  const [reference, setReference] = useState(resend?.reference ?? "");
  const [errors, setErrors] = useState<Errors>({});

  const money = useMoneyRequest<TransferDraft, Transfer, TransferSent>({
    kind: "transfer",
    accountId,
    carriedId: resend?.id ?? null,
    submit: (draft, id) =>
      runRequest({ method: "POST", path: "/api/transfers", transactionId: id, expectedId: id }, () =>
        api.POST("/api/transfers", { body: { id, from_account_id: accountId, to_account_id: draft.recipient.id, amount: draft.amount, reference: draft.reference } }),
      ),
    toSent: (draft, data) => ({
      receipt: {
        id: data.id,
        kind: "transfer",
        from_account_id: data.from_account_id,
        from_name: account?.owner_name ?? null,
        to_account_id: data.to_account_id,
        to_name: draft.recipient.name ?? "",
        amount: data.amount,
        reference: data.reference,
        created_at: data.created_at,
      },
      balanceAfter: data.from_balance_after,
      updatedAt: data.updated_at,
    }),
    fromTransaction: (_draft, transaction) => ({ receipt: transaction, balanceAfter: null, updatedAt: null }),
    describe: (draft) => ({ amount: draft.amount, counterpartyName: draft.recipient.name, counterpartyId: draft.recipient.id, reference: draft.reference }),
    onSent: (sent) => {
      // Read-your-writes (SCREENS.md 1.7.2): the response is newer than any replica read.
      if (sent.balanceAfter !== null && sent.updatedAt !== null) balances.record(accountId, { balance: sent.balanceAfter, updatedAt: sent.updatedAt });
      void invalidateAccountReads(queryClient, accountId);
    },
  });
  const { state } = money;

  // A rejection's field error shows until the person edits the form again.
  const serverErrors: Errors = state.status === "rejected" && state.rejection.field ? { [state.rejection.field]: state.rejection.message } : {};
  const shownErrors = { ...serverErrors, ...errors };
  const edited = () => {
    if (state.status === "rejected") money.edit();
  };

  /** Client-side checks before review (SCREENS.md 4.2). The server repeats every check. */
  const review = (event: FormEvent) => {
    event.preventDefault();
    if (freezeReason !== null) return;
    const next: Errors = {};
    if (!recipient) next.recipient = "Choose who to send money to.";
    else if (recipient.id === accountId) next.recipient = rejectionFor("transfer", "SAME_ACCOUNT").message;
    const checked = checkAmount(amount, { balance: shown.balance });
    if (!checked.ok) next.amount = checked.message;
    if (reference.length > 140) next.reference = "Use 140 characters or fewer.";
    setErrors(next);
    if (!recipient || !checked.ok || Object.keys(next).length > 0) return;
    const trimmed = reference.trim();
    money.review({ recipient, amount: checked.apiAmount, reference: trimmed === "" ? null : trimmed });
  };

  const startAnother = () => {
    setRecipient(null);
    setAmount("");
    setReference("");
    setErrors({});
    money.reset();
  };

  const draft = state.status === "reviewing" ? state.draft : null;

  return (
    <div className="mx-auto flex max-w-form flex-col gap-md">
      <PageHeader title="Send money" />
      {FORM_STATES.has(state.status) ? (
        <form onSubmit={review} noValidate className="flex flex-col gap-md">
          <RecipientField
            accountId={accountId}
            value={recipient}
            onChange={(next) => {
              setRecipient(next);
              setErrors((current) => {
                const next = { ...current };
                delete next.recipient;
                return next;
              });
              edited();
            }}
            error={shownErrors.recipient}
          />
          <Field label="Amount" error={shownErrors.amount} helper={shown.balance === null ? "Balance unavailable" : `Balance ${formatMoney(shown.balance)}`}>
            {(control) => (
              <AmountInput
                {...control}
                value={amount}
                onValueChange={(value) => {
                  setAmount(value);
                  edited();
                }}
              />
            )}
          </Field>
          <Field label="Reference (optional)" error={shownErrors.reference} helper="Up to 140 characters.">
            {(control) => (
              <TextInput
                {...control}
                value={reference}
                maxLength={140}
                onChange={(event) => {
                  setReference(event.target.value);
                  edited();
                }}
              />
            )}
          </Field>
          <div>
            <Button type="submit" loading={state.status === "submitting"} disabled={freezeReason !== null} disabledReason={freezeReason ?? undefined}>
              Review
            </Button>
          </div>
        </form>
      ) : (
        <OutcomePanel
          kind="transfer"
          state={state}
          onCheck={() => void money.check()}
          onReset={state.status === "sent" ? startAnother : money.reset}
          onSendAgain={() => {
            if (state.status === "not_sent") money.review(state.draft);
          }}
          renderSent={(sent, id) => {
            const linkState: ReceiptLinkState = { knownSent: true, receipt: sent.receipt };
            const newBalance = newBalanceAfter(sent.balanceAfter, sent.receipt.created_at, shown);
            return (
              <InlineAlert
                variant="success"
                title={SENT_TITLE.transfer}
                announce
                actions={
                  <>
                    <Link to={`/activity/${id}`} state={linkState} className={buttonClasses("secondary")}>
                      View receipt
                    </Link>
                    <Button variant="ghost" onClick={startAnother}>
                      Send another
                    </Button>
                  </>
                }
              >
                <p>{`${formatMoney(sent.receipt.amount)} to ${sent.receipt.to_name || "the recipient"}.`}</p>
                <p>{newBalance === null ? "New balance unavailable." : `New balance ${formatMoney(newBalance)}`}</p>
              </InlineAlert>
            );
          }}
        />
      )}
      {state.status === "submitting" ? (
        <p role="status" className="flex items-center gap-xs text-body-md text-fg">
          <Spinner />
          {`Sending ${formatMoney(state.draft.amount)}`}
        </p>
      ) : null}
      {state.status === "rejected" ? <RejectedNote rejection={state.rejection} debug={state.debug} /> : null}
      <Dialog
        open={state.status === "reviewing"}
        onClose={money.back}
        title="Review transfer"
        footer={
          draft ? (
            <>
              <Button variant="secondary" onClick={money.back}>
                Back
              </Button>
              <Button onClick={() => void money.send()} disabled={freezeReason !== null} disabledReason={freezeReason ?? undefined}>
                {`Send ${formatMoney(draft.amount)}`}
              </Button>
            </>
          ) : null
        }
      >
        {draft ? (
          <DescriptionList
            items={[
              { label: "From", value: <span className="flex flex-wrap items-center gap-xs">{account?.owner_name ?? "Active account"} <IdText id={accountId} name="Account ID" /></span> },
              { label: "To", value: <span className="flex flex-wrap items-center gap-xs">{draft.recipient.name ?? "Unchecked account"} <IdText id={draft.recipient.id} name="Recipient ID" /></span> },
              { label: "Amount", value: formatMoney(draft.amount) },
              { label: "Reference", value: draft.reference ?? "None" },
            ]}
          />
        ) : null}
      </Dialog>
    </div>
  );
};
