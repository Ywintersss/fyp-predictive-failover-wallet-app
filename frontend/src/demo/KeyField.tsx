import { CircleCheck, Eye, EyeOff } from "lucide-react";
import { useState, type FormEvent } from "react";
import { useApi } from "../app/ApiContext";
import { useFrozen } from "../app/runStatus";
import { Button } from "../components/actions/Button";
import { IconButton } from "../components/actions/IconButton";
import { Field } from "../components/forms/Field";
import { inputClasses } from "../components/forms/TextInput";
import { cn } from "../lib/cn";
import { NO_ANSWER } from "./alerts";
import { checkDemoKey, type KeyCheckResult } from "./client";
import { forgetDemoKey, saveDemoKey, useDemoKey } from "./keyStore";

const MESSAGES: Record<Exclude<KeyCheckResult, "accepted">, string> = {
  rejected: "Key not accepted. Check it and try again.",
  rate_limited: "Too many wrong keys. Try again in a minute.",
  no_answer: NO_ANSWER.title,
};

/**
 * DESIGN 10.8 secret field. Critical: the value lives only in this input until X3 accepts it,
 * then only in sessionStorage. It is never read from or written to a URL, and never logged.
 */
export const KeyField = ({ disabledReason }: { disabledReason: string | null }) => {
  const api = useApi();
  const storedKey = useDemoKey();
  // X3 is a request like any other: the read freeze stops it (SCREENS 1.6 item 1).
  const frozen = useFrozen();
  const [value, setValue] = useState("");
  const [visible, setVisible] = useState(false);
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const check = async (event: FormEvent) => {
    event.preventDefault();
    const key = value.trim();
    if (key === "" || checking || frozen || disabledReason !== null) return;
    setChecking(true);
    setError(null);
    try {
      const { result } = await checkDemoKey(api, key);
      if (result === "accepted") {
        saveDemoKey(key);
        setValue("");
      } else {
        setError(MESSAGES[result]);
      }
    } catch (failure) {
      // checkDemoKey never throws; this is a bug, reported without the key.
      console.error("Demo key check failed unexpectedly", failure instanceof Error ? failure.name : "unknown");
      setError(NO_ANSWER.title);
    } finally {
      setChecking(false);
    }
  };

  if (storedKey !== null) {
    return (
      <div className="flex flex-wrap items-center gap-sm">
        <p className="inline-flex items-center gap-xs text-label-md text-success-fg">
          <CircleCheck aria-hidden className="size-4" />
          Key accepted
        </p>
        <Button variant="ghost" size="sm" onClick={forgetDemoKey}>
          Forget key
        </Button>
      </div>
    );
  }

  return (
    <form onSubmit={check} className="flex flex-wrap items-end gap-sm" noValidate>
      <Field label="Demo key" helper="Needed for Start, Inject fault and Abort. Watching needs no key." error={error ?? undefined} className="min-w-0 flex-1">
        {(control) => (
          <div className="flex gap-xs">
            <input
              {...control}
              type={visible ? "text" : "password"}
              autoComplete="off"
              spellCheck={false}
              value={value}
              onChange={(event) => setValue(event.target.value)}
              className={cn(inputClasses, "flex-1")}
            />
            <IconButton label="Show key" icon={visible ? EyeOff : Eye} aria-pressed={visible} onClick={() => setVisible((shown) => !shown)} />
          </div>
        )}
      </Field>
      <Button type="submit" variant="secondary" loading={checking} disabled={disabledReason !== null} disabledReason={disabledReason ?? undefined}>
        Check key
      </Button>
    </form>
  );
};
