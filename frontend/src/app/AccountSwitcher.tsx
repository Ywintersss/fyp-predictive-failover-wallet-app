import { useQueryClient } from "@tanstack/react-query";
import { useRef, useState, type FormEvent } from "react";
import { Button } from "../components/actions/Button";
import { CopyIdButton } from "../components/data/CopyIdButton";
import { Popover } from "../components/disclosure/Popover";
import { AccountPicker, type AccountOption } from "../components/forms/AccountPicker";
import { Field } from "../components/forms/Field";
import { TextInput } from "../components/forms/TextInput";
import { isUuid } from "../lib/ids";
import { ReadError } from "../lib/reads";
import { useActiveAccount } from "./activeAccount";
import { useApi } from "./ApiContext";
import { queryKeys, readAccount, readAccountSearch, readAccounts } from "./queries";
import { useFreezeReason } from "./runStatus";
import { useWalletQuery } from "./useWalletQuery";

/**
 * "Find account" (SCREENS.md 1.8.2, extended): a full ID is checked with A2 before switching;
 * any other text is a name search with Q1 q on the server, so every account can be found.
 */
const FindAccountForm = ({ onFound }: { onFound: (id: string) => void }) => {
  const api = useApi();
  const queryClient = useQueryClient();
  const formRef = useRef<HTMLFormElement>(null);
  const [value, setValue] = useState("");
  const [error, setError] = useState<string | undefined>();
  const [checking, setChecking] = useState(false);
  const [matches, setMatches] = useState<AccountOption[]>([]);
  const freezeReason = useFreezeReason();

  // Switches, then resets the form and closes the popover that holds it.
  const finish = (id: string) => {
    setError(undefined);
    setValue("");
    setMatches([]);
    onFound(id);
    const popover = formRef.current?.closest<HTMLElement>("[popover]");
    if (popover && typeof popover.hidePopover === "function") popover.hidePopover();
  };

  const findByName = async (query: string) => {
    setMatches([]);
    setChecking(true);
    try {
      const page = await queryClient.fetchQuery({ queryKey: queryKeys.accountSearch(query), queryFn: () => readAccountSearch(api, query) });
      const found = page.items.map((item): AccountOption => ({ id: item.id, ownerName: item.owner_name }));
      setMatches(found.length > 1 ? found : []);
      const [only] = found;
      if (found.length === 1 && only) return finish(only.id);
      setError(found.length === 0 ? "No account matches that name or ID." : "More than one account matches. Pick one below.");
    } catch (caught) {
      console.warn("Find account: the name search failed", caught);
      setError("Can't search right now. Try again in a moment.");
    } finally {
      setChecking(false);
    }
  };

  const findById = async (id: string) => {
    setMatches([]);
    setChecking(true);
    try {
      await queryClient.fetchQuery({ queryKey: queryKeys.account(id), queryFn: () => readAccount(api, id) });
      finish(id);
    } catch (caught) {
      const notFound = caught instanceof ReadError && caught.status === 404;
      if (!notFound) console.warn("Find account: the account check failed", caught);
      setError(notFound ? "No account with that ID." : "Can't check that ID right now. Try again in a moment.");
    } finally {
      setChecking(false);
    }
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (freezeReason !== null) return;
    const query = value.trim();
    if (query === "") {
      setError("Enter a name or an account ID.");
      return;
    }
    if (isUuid(query)) await findById(query);
    else await findByName(query);
  };

  return (
    <form ref={formRef} onSubmit={(event) => void submit(event)} className="flex flex-col gap-sm">
      <Field label="Name or account ID" error={error}>
        {(control) => <TextInput {...control} value={value} onChange={(event) => setValue(event.target.value)} autoComplete="off" spellCheck={false} />}
      </Field>
      {matches.length > 0 ? (
        <div role="group" aria-label="Matching accounts" className="flex max-h-48 flex-col gap-xs overflow-y-auto">
          {matches.map((match) => (
            <Button key={match.id} type="button" variant="ghost" disabled={freezeReason !== null} onClick={() => finish(match.id)}>
              {match.ownerName}
            </Button>
          ))}
        </div>
      ) : null}
      <Button type="submit" variant="secondary" loading={checking} disabled={freezeReason !== null} disabledReason={freezeReason ?? undefined}>
        Use this account
      </Button>
    </form>
  );
};

/** Active account picker (SCREENS.md 1.8): the first 50 accounts from Q1, plus Find account. */
export const AccountSwitcher = () => {
  const api = useApi();
  const { accountId, account, setAccountId } = useActiveAccount();
  const accounts = useWalletQuery({ queryKey: queryKeys.accounts(), queryFn: () => readAccounts(api) });

  const options: AccountOption[] = (accounts.data?.items ?? []).map((item) => ({ id: item.id, ownerName: item.owner_name }));
  // The active account may be beyond the first 50, or the list may have failed: keep it selectable.
  if (accountId !== null && !options.some((option) => option.id === accountId)) {
    options.unshift({ id: accountId, ownerName: account?.owner_name ?? "Current account" });
  }

  return (
    <div className="flex flex-wrap items-center gap-xs">
      <AccountPicker aria-label="Active account" accounts={options} value={accountId ?? ""} onChange={setAccountId} className="max-w-[16rem]" />
      {accountId !== null ? <CopyIdButton id={accountId} name="active account ID" /> : null}
      <Popover label="Find account">
        <FindAccountForm onFound={setAccountId} />
      </Popover>
    </div>
  );
};
