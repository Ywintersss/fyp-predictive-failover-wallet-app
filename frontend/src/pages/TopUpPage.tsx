import { useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { Link } from "react-router";
import type { components } from "../api/schema";
import { useRequiredAccount } from "../app/activeAccount";
import { useApi } from "../app/ApiContext";
import { newBalanceAfter, useBalanceStore, useDisplayedBalance } from "../app/balances";
import { invalidateAccountReads } from "../app/queries";
import type { ReceiptLinkState } from "../app/receiptState";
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
import { PageHeader } from "../components/layout/PageHeader";
import { runRequest, type Transaction } from "../lib/api";
import { checkAmount, formatMoney, TOPUP_CAP_SEN } from "../lib/money";
import { SENT_TITLE } from "../outcome/messages";
import { OutcomePanel, RejectedNote } from "../outcome/OutcomePanel";
import { useMoneyRequest } from "../outcome/useMoneyRequest";

type TopUp = components["schemas"]["TopUp"];
type TopUpDraft = { amount: string };
type TopUpSent = { receipt: Transaction; balanceAfter: string | null; updatedAt: string | null };

const FORM_STATES = new Set(["editing", "reviewing", "submitting", "rejected"]);

/** SCREENS.md 4.3: add money to the active account, with the same outcome model as sending. */
export const TopUpPage = () => {
  const api = useApi();
  const queryClient = useQueryClient();
  const balances = useBalanceStore();
  const { accountId, account } = useRequiredAccount();
  const shown = useDisplayedBalance(accountId);
  const freezeReason = useFreezeReason();
  // "Top up again" from the session list: prefill and carry that attempt's ID (CC-049).
  const resend = useResendAttempt(accountId, "topup");
  const [amount, setAmount] = useState(resend?.amount ?? "");
  const [amountError, setAmountError] = useState<string | undefined>();

  const money = useMoneyRequest<TopUpDraft, TopUp, TopUpSent>({
    kind: "topup",
    accountId,
    carriedId: resend?.id ?? null,
    submit: (draft, id) =>
      runRequest({ method: "POST", path: "/api/topups", transactionId: id, expectedId: id }, () =>
        api.POST("/api/topups", { body: { id, account_id: accountId, amount: draft.amount } }),
      ),
    toSent: (_draft, data) => ({
      receipt: {
        id: data.id,
        kind: "topup",
        from_account_id: null,
        from_name: null,
        to_account_id: data.account_id,
        to_name: account?.owner_name ?? "",
        amount: data.amount,
        reference: null,
        created_at: data.created_at,
      },
      balanceAfter: data.balance_after,
      updatedAt: data.updated_at,
    }),
    fromTransaction: (_draft, transaction) => ({ receipt: transaction, balanceAfter: null, updatedAt: null }),
    describe: (draft) => ({ amount: draft.amount, counterpartyName: null, counterpartyId: null, reference: null }),
    onSent: (sent) => {
      // Read-your-writes (SCREENS.md 1.7.3): balance_after and updated_at from T2 (G1).
      if (sent.balanceAfter !== null && sent.updatedAt !== null) balances.record(accountId, { balance: sent.balanceAfter, updatedAt: sent.updatedAt });
      void invalidateAccountReads(queryClient, accountId);
    },
  });
  const { state } = money;
  const serverError = state.status === "rejected" && state.rejection.field === "amount" ? state.rejection.message : undefined;

  const review = (event: FormEvent) => {
    event.preventDefault();
    if (freezeReason !== null) return;
    const checked = checkAmount(amount, { capSen: TOPUP_CAP_SEN });
    setAmountError(checked.ok ? undefined : checked.message);
    if (checked.ok) money.review({ amount: checked.apiAmount });
  };

  const startAnother = () => {
    setAmount("");
    setAmountError(undefined);
    money.reset();
  };

  const draft = state.status === "reviewing" ? state.draft : null;

  return (
    <div className="mx-auto flex max-w-form flex-col gap-md">
      <PageHeader title="Top up" />
      {FORM_STATES.has(state.status) ? (
        <form onSubmit={review} noValidate className="flex flex-col gap-md">
          <p className="text-body-md text-fg-muted">{shown.balance === null ? "Balance unavailable" : `Balance ${formatMoney(shown.balance)}`}</p>
          <Field label="Amount" error={amountError ?? serverError} helper="Max RM 10,000.00 per top-up">
            {(control) => (
              <AmountInput
                {...control}
                value={amount}
                onValueChange={(value) => {
                  setAmount(value);
                  if (state.status === "rejected") money.edit();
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
          kind="topup"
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
                title={SENT_TITLE.topup}
                announce
                actions={
                  <>
                    <Link to={`/activity/${id}`} state={linkState} className={buttonClasses("secondary")}>
                      View receipt
                    </Link>
                    <Button variant="ghost" onClick={startAnother}>
                      Top up again
                    </Button>
                  </>
                }
              >
                <p>{`${formatMoney(sent.receipt.amount)} added.`}</p>
                <p>{newBalance === null ? "New balance unavailable." : `New balance ${formatMoney(newBalance)}`}</p>
              </InlineAlert>
            );
          }}
        />
      )}
      {state.status === "submitting" ? (
        <p role="status" className="flex items-center gap-xs text-body-md text-fg">
          <Spinner />
          {`Adding ${formatMoney(state.draft.amount)}`}
        </p>
      ) : null}
      {state.status === "rejected" ? <RejectedNote rejection={state.rejection} debug={state.debug} /> : null}
      <Dialog
        open={state.status === "reviewing"}
        onClose={money.back}
        title="Review top-up"
        footer={
          draft ? (
            <>
              <Button variant="secondary" onClick={money.back}>
                Back
              </Button>
              <Button onClick={() => void money.send()} disabled={freezeReason !== null} disabledReason={freezeReason ?? undefined}>
                {`Add ${formatMoney(draft.amount)}`}
              </Button>
            </>
          ) : null
        }
      >
        {draft ? (
          <DescriptionList
            items={[
              { label: "Account", value: <span className="flex flex-wrap items-center gap-xs">{account?.owner_name ?? "Active account"} <IdText id={accountId} name="Account ID" /></span> },
              { label: "Amount", value: formatMoney(draft.amount) },
            ]}
          />
        ) : null}
      </Dialog>
    </div>
  );
};
