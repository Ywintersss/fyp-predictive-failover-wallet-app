import { useQueryClient } from "@tanstack/react-query";
import { CircleAlert } from "lucide-react";
import { useId, useRef, useState } from "react";
import { IdText } from "../components/data/IdText";
import { AccountPicker } from "../components/forms/AccountPicker";
import { Field } from "../components/forms/Field";
import { TextInput } from "../components/forms/TextInput";
import { cn } from "../lib/cn";
import { isUuid } from "../lib/ids";
import { ReadError } from "../lib/reads";
import { rejectionFor } from "../outcome/messages";
import { useApi } from "./ApiContext";
import { queryKeys, readAccount, readAccountSearch, readAccounts, readRecipients } from "./queries";
import { useFreezeReason } from "./runStatus";
import { useWalletQuery } from "./useWalletQuery";

export type Recipient = { id: string; name: string | null };

const SAME_ACCOUNT = rejectionFor("transfer", "SAME_ACCOUNT").message;

export type RecipientFieldProps = { accountId: string; value: Recipient | null; onChange: (recipient: Recipient) => void; error?: string };

/**
 * SCREENS.md 4.2.1: recent recipients as chips, an account picker, and a pasted ID checked with
 * A2 on blur. Text that is not an ID is a name search with Q1 q (CC-182). The active account is
 * never offered.
 */
export const RecipientField = ({ accountId, value, onChange, error }: RecipientFieldProps) => {
  const api = useApi();
  const queryClient = useQueryClient();
  const freezeReason = useFreezeReason();
  const errorId = useId();
  const [pasted, setPasted] = useState("");
  const [pasteNote, setPasteNote] = useState<{ error?: string; helper?: string }>({});
  const [matches, setMatches] = useState<Recipient[]>([]);
  // CC-064: each lookup and each chip or picker choice bumps a counter, so a slow A2 answer can
  // tell that it is stale (a newer lookup) or superseded (a choice made after it began).
  const lookupSeq = useRef(0);
  const choiceSeq = useRef(0);
  const choose = (recipient: Recipient) => {
    choiceSeq.current += 1;
    setMatches([]);
    onChange(recipient);
  };

  const recent = useWalletQuery({ queryKey: queryKeys.recipients(accountId), queryFn: () => readRecipients(api, accountId) });
  const accounts = useWalletQuery({ queryKey: queryKeys.accounts(), queryFn: () => readAccounts(api) });
  const chips = (recent.data?.items ?? []).filter((item) => item.account_id !== accountId);
  const options = (accounts.data?.items ?? []).filter((item) => item.id !== accountId).map((item) => ({ id: item.id, ownerName: item.owner_name }));

  // Name search: one match is chosen, several are listed, none is an error. Same stale rules as A2.
  const searchName = async (query: string, current: () => boolean, unchosen: () => boolean) => {
    try {
      const page = await queryClient.fetchQuery({ queryKey: queryKeys.accountSearch(query), queryFn: () => readAccountSearch(api, query) });
      if (!current()) return;
      const found = page.items.filter((item) => item.id !== accountId).map((item): Recipient => ({ id: item.id, name: item.owner_name }));
      const [only] = found;
      if (found.length === 0) return setPasteNote({ error: "No account matches that name or ID." });
      if (found.length === 1 && only) {
        setPasteNote({});
        if (unchosen()) onChange(only);
        return;
      }
      setPasteNote({ helper: "More than one account matches. Pick one below." });
      setMatches(found);
    } catch (caught) {
      if (!current()) return;
      console.warn("Recipient name search failed", caught);
      setPasteNote({ error: "Can't search right now. Try again in a moment." });
    }
  };

  const checkPasted = async () => {
    // No lookups during a run (SCREENS.md 1.6, CC-054): the field is disabled and a blur does nothing.
    if (freezeReason !== null) return;
    const lookup = ++lookupSeq.current;
    const choiceAtStart = choiceSeq.current;
    const id = pasted.trim();
    setMatches([]);
    if (id === "") return setPasteNote({});
    const current = () => lookup === lookupSeq.current;
    const unchosen = () => choiceSeq.current === choiceAtStart;
    if (!isUuid(id)) return searchName(id, current, unchosen);
    if (id === accountId) return setPasteNote({ error: SAME_ACCOUNT });
    try {
      const account = await queryClient.fetchQuery({ queryKey: queryKeys.account(id), queryFn: () => readAccount(api, id) });
      if (!current()) return;
      setPasteNote({});
      if (unchosen()) onChange({ id, name: account.owner_name });
    } catch (caught) {
      if (!current()) return;
      if (caught instanceof ReadError && caught.status === 404) {
        setPasteNote({ error: "No account with that ID. Check the ID and try again." });
        return;
      }
      console.warn("Recipient check failed; the server checks the ID again on send", caught);
      setPasteNote({ helper: "Can't check this ID right now. The service checks it again when you send." });
      if (unchosen()) onChange({ id, name: null });
    }
  };

  return (
    <fieldset className="flex flex-col gap-sm" aria-describedby={error ? errorId : undefined}>
      <legend className="pb-xs text-label-md text-fg">Recipient</legend>
      {chips.length > 0 ? (
        <div role="group" aria-label="Recent recipients" className="flex flex-wrap gap-xs">
          {chips.map((chip) => {
            const pressed = value?.id === chip.account_id;
            return (
              <button
                key={chip.account_id}
                type="button"
                aria-pressed={pressed}
                onClick={() => choose({ id: chip.account_id, name: chip.owner_name })}
                className={cn(
                  "inline-flex h-control-sm items-center rounded-full border px-sm text-label-md transition-colors duration-150",
                  pressed ? "border-accent bg-accent-subtle text-accent-text" : "border-border-input bg-surface text-fg hover:bg-muted",
                )}
              >
                {chip.owner_name}
              </button>
            );
          })}
        </div>
      ) : null}
      <Field label="Choose an account">
        {(control) => (
          <AccountPicker
            {...control}
            accounts={options}
            value={options.some((option) => option.id === value?.id) ? (value?.id ?? "") : ""}
            onChange={(id) => choose({ id, name: options.find((option) => option.id === id)?.ownerName ?? null })}
          />
        )}
      </Field>
      <Field label="Account ID or name" error={pasteNote.error} helper={freezeReason ?? pasteNote.helper}>
        {(control) => (
          <TextInput
            {...control}
            value={pasted}
            onChange={(event) => setPasted(event.target.value)}
            onBlur={() => void checkPasted()}
            disabled={freezeReason !== null}
            autoComplete="off"
            spellCheck={false}
          />
        )}
      </Field>
      {matches.length > 0 ? (
        <div role="group" aria-label="Matching accounts" className="flex flex-wrap gap-xs">
          {matches.map((match) => (
            <button
              key={match.id}
              type="button"
              disabled={freezeReason !== null}
              onClick={() => {
                setPasteNote({});
                choose(match);
              }}
              className="inline-flex h-control-sm items-center rounded-full border border-border-input bg-surface px-sm text-label-md text-fg transition-colors duration-150 hover:bg-muted disabled:cursor-not-allowed disabled:opacity-50"
            >
              {match.name}
            </button>
          ))}
        </div>
      ) : null}
      {value ? (
        <p className="flex flex-wrap items-center gap-xs text-body-md text-fg">
          Sending to {value.name ?? "an account that could not be checked"} <IdText id={value.id} name="Recipient ID" />
        </p>
      ) : null}
      {error ? (
        <p id={errorId} className="flex items-start gap-xs text-body-sm text-danger-fg">
          <CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
          <span>{error}</span>
        </p>
      ) : null}
    </fieldset>
  );
};
