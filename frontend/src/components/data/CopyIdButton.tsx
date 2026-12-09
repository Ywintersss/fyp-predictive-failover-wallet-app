import { Copy } from "lucide-react";
import { useState } from "react";
import { IconButton } from "../actions/IconButton";
import { useToast } from "../feedback/Toast";

/** Copies an ID; a toast confirms, and a failure is shown, never swallowed (DESIGN.md 10.3). */
export const CopyIdButton = ({ id, name }: { id: string; name: string }) => {
  const toast = useToast();
  const [copyFailed, setCopyFailed] = useState(false);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(id);
      setCopyFailed(false);
      // The name may start lowercase inside a label ("Copy active account ID"); the toast is a sentence.
      toast.show(`${name.charAt(0).toUpperCase()}${name.slice(1)} copied`);
    } catch (error) {
      console.error(`Copying ${name} failed`, error);
      setCopyFailed(true);
    }
  };

  return (
    <>
      <IconButton label={`Copy ${name}`} icon={Copy} onClick={() => void copy()} />
      {copyFailed ? (
        <span role="alert" className="text-body-sm text-danger-fg">
          Copy failed. Select the ID and copy it.
        </span>
      ) : null}
    </>
  );
};
