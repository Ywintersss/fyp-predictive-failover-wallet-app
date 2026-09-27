import { useQueryClient } from "@tanstack/react-query";
import { useRef, useState, type FormEvent } from "react";
import { Button } from "../components/actions/Button";
import { Popover } from "../components/disclosure/Popover";
import { AccountPicker, type AccountOption } from "../components/forms/AccountPicker";
import { Field } from "../components/forms/Field";
import { TextInput } from "../components/forms/TextInput";
import { isUuid } from "../lib/ids";
import { ReadError } from "../lib/reads";
import { useActiveAccount } from "./activeAccount";
import { useApi } from "./ApiContext";
import { queryKeys, readAccount, readAccounts } from "./queries";
import { useFreezeReason } from "./runStatus";
import { useWalletQuery } from "./useWalletQuery";

/** "Find by ID" (SCREENS.md 1.8.2): checks the ID with A2 before switching to it. */
const FindAccountForm = ({ onFound }: { onFound: (id: string) => void }) => {
  const api = useApi();
  const queryClient = useQueryClient();
  const formRef = useRef<HTMLFormElement>(null);
  const [value, setValue] = useState("");
  const [error, setError] = useState<string | undefined>();
  const [checking, setChecking] = useState(false);
  const freezeReason = useFreezeReason();

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (freezeReason !== null) return;
    const id = value.trim();
    if (!isUuid(id)) {
      setError("Enter a full account ID.");
      return;
    }
    setChecking(true);
    try {
      await queryClient.fetchQuery({ queryKey: queryKeys.account(id), queryFn: () => readAccount(api, id) });
      setError(undefined);
      setValue("");
      onFound(id);
      const popover = formRef.current?.closest<HTMLElement>("[popover]");
      if (popover && typeof popover.hidePopover === "function") popover.hidePopover();
    } catch (caught) {
      const notFound = caught instanceof ReadError && caught.status === 404;
      if (!notFound) console.warn("Find by ID: the account check failed", caught);
      setError(notFound ? "No account with that ID." : "Can't check that ID right now. Try again in a moment.");
    } finally {
      setChecking(false);
    }
  };

  return (
    <form ref={formRef} onSubmit={(event) => void submit(event)} className="flex flex-col gap-sm">
      <Field label="Account ID" error={error}>
        {(control) => <TextInput {...control} value={value} onChange={(event) => setValue(event.target.value)} autoComplete="off" spellCheck={false} />}
      </Field>
      <Button type="submit" variant="secondary" loading={checking} disabled={freezeReason !== null} disabledReason={freezeReason ?? undefined}>
        Use this account
      </Button>
    </form>
  );
};

/** Active account picker (SCREENS.md 1.8): the first 50 accounts from Q1, plus Find by ID. */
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
      <Popover label="Find by ID">
        <FindAccountForm onFound={setAccountId} />
      </Popover>
    </div>
  );
};
