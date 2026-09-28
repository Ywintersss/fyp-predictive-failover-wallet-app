import { useQueryClient } from "@tanstack/react-query";
import { useRef, useState, type FormEvent } from "react";
import { useLocation, useNavigate } from "react-router";
import type { components } from "../api/schema";
import { useActiveAccount } from "../app/activeAccount";
import { useApi } from "../app/ApiContext";
import { queryKeys } from "../app/queries";
import { isNeedsAccountState } from "../app/RequireAccount";
import { useFreezeReason } from "../app/runStatus";
import { Button } from "../components/actions/Button";
import { IdText } from "../components/data/IdText";
import { DebugDetails } from "../components/failover/DebugDetails";
import { InlineAlert } from "../components/feedback/InlineAlert";
import { Field } from "../components/forms/Field";
import { Select } from "../components/forms/Select";
import { TextInput } from "../components/forms/TextInput";
import { PageHeader } from "../components/layout/PageHeader";
import { runRequest, type RequestDebug } from "../lib/api";

type Account = components["schemas"]["Account"];
type Result =
  | { state: "opened"; account: Account }
  | { state: "failed"; message: string; id: string; debug: RequestDebug }
  | { state: "unknown"; id: string; debug: RequestDebug };

/** SCREENS.md 4.7: create an account to use in the wallet. */
export const OpenAccountPage = () => {
  const api = useApi();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const location = useLocation();
  const { setAccountId } = useActiveAccount();
  const freezeReason = useFreezeReason();
  const [name, setName] = useState("");
  const [nameError, setNameError] = useState<string | undefined>();
  const [result, setResult] = useState<Result | null>(null);
  const [submitting, setSubmitting] = useState(false);
  // G4, CC-053: after "Status unknown" the ID is carried through name edits until an attempt
  // is opened or gets a 409, so a late first commit cannot open a second account.
  const carriedId = useRef<string | null>(null);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (freezeReason !== null || submitting) return;
    const ownerName = name.trim();
    if (ownerName === "") return setNameError("Enter the owner's name.");
    if (ownerName.length > 80) return setNameError("Use 80 characters or fewer.");
    setNameError(undefined);
    const id = carriedId.current ?? crypto.randomUUID();
    setSubmitting(true);
    try {
      const { outcome, data, debug } = await runRequest({ method: "POST", path: "/api/accounts", transactionId: id, expectedId: id }, () =>
        api.POST("/api/accounts", { body: { id, owner_name: ownerName, currency: "MYR" } }),
      );
      if (outcome.state === "sent" && data) {
        carriedId.current = null;
        setResult({ state: "opened", account: data });
        void queryClient.invalidateQueries({ queryKey: queryKeys.accounts() });
      } else if (outcome.state === "rejected") {
        setResult(null);
        setNameError("The service didn't accept this name. Use 1 to 80 characters.");
      } else if (outcome.state === "failed") {
        if (outcome.code === "IDEMPOTENCY_CONFLICT") carriedId.current = null;
        const message =
          outcome.code === "IDEMPOTENCY_CONFLICT" ? "This account ID was already used. Open the account again." : "The service is unavailable. Try again in a moment.";
        setResult({ state: "failed", message, id, debug });
      } else {
        carriedId.current = id;
        setResult({ state: "unknown", id, debug });
      }
    } catch (error) {
      // runRequest never throws; anything here is a bug, and the account may exist.
      console.error("Open account failed unexpectedly", error);
      carriedId.current = id;
      setResult({ state: "unknown", id, debug: { method: "POST", path: "/api/accounts", status: null, kind: "network", code: null, requestId: null, transactionId: id, elapsedMs: 0, startedAtUtc: new Date().toISOString() } });
    } finally {
      setSubmitting(false);
    }
  };

  const use = (accountId: string, to: string) => {
    setAccountId(accountId);
    void navigate(to);
  };

  return (
    <div className="mx-auto flex max-w-form flex-col gap-md">
      <PageHeader title="Open account" />
      {isNeedsAccountState(location.state) && result?.state !== "opened" ? <InlineAlert variant="info" title="Pick an account or open a new one." /> : null}
      {result?.state === "opened" ? (
        <InlineAlert
          variant="success"
          title="Account opened"
          announce
          actions={
            <>
              <Button onClick={() => use(result.account.id, "/")}>Use this account</Button>
              <Button variant="secondary" onClick={() => use(result.account.id, "/topup")}>
                Top up
              </Button>
            </>
          }
        >
          <p className="flex flex-wrap items-center gap-xs">
            {result.account.owner_name} <IdText id={result.account.id} name="Account ID" />
          </p>
        </InlineAlert>
      ) : (
        <form onSubmit={(event) => void submit(event)} noValidate className="flex flex-col gap-md">
          <Field label="Owner name" error={nameError}>
            {(control) => <TextInput {...control} value={name} maxLength={80} autoComplete="name" onChange={(event) => setName(event.target.value)} />}
          </Field>
          <Field label="Currency" helper="Other currencies aren't available yet.">
            {(control) => (
              <Select {...control} value="MYR" disabled onChange={() => undefined}>
                <option value="MYR">MYR</option>
              </Select>
            )}
          </Field>
          <div>
            <Button type="submit" loading={submitting} disabled={freezeReason !== null} disabledReason={freezeReason ?? undefined}>
              Open account
            </Button>
          </div>
        </form>
      )}
      {result?.state === "unknown" ? (
        <div className="flex flex-col gap-sm">
          <InlineAlert variant="warning" title="Status unknown" announce>
            <p>Check the account list before opening another.</p>
            <p className="mt-xs flex flex-wrap items-center gap-xs text-body-sm text-fg-muted">
              Account ID <IdText id={result.id} name="Account ID" />
            </p>
          </InlineAlert>
          <DebugDetails debug={result.debug} />
        </div>
      ) : null}
      {result?.state === "failed" ? (
        <div className="flex flex-col gap-sm">
          <InlineAlert variant="danger" title="Account not opened" announce>
            {result.message}
          </InlineAlert>
          <DebugDetails debug={result.debug} />
        </div>
      ) : null}
    </div>
  );
};
