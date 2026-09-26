import { Copy } from "lucide-react";
import { useState } from "react";
import { middleTruncate } from "../../lib/ids";
import { IconButton } from "../actions/IconButton";
import { useToast } from "../feedback/Toast";

/**
 * JetBrains Mono ID with middle truncation and a copy button (DESIGN.md 10.3).
 * The full ID is in the title and in screen-reader text.
 */
export const IdText = ({ id, name }: { id: string; name: string }) => {
  const toast = useToast();
  const [copyFailed, setCopyFailed] = useState(false);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(id);
      setCopyFailed(false);
      toast.show(`${name} copied`);
    } catch (error) {
      console.error(`Copying ${name} failed`, error);
      setCopyFailed(true);
    }
  };

  return (
    <span className="inline-flex flex-wrap items-center gap-xs">
      <span className="font-mono text-mono-sm text-fg">
        <span aria-hidden title={id}>
          {middleTruncate(id)}
        </span>
        <span className="sr-only">{id}</span>
      </span>
      <IconButton label={`Copy ${name}`} icon={Copy} onClick={() => void copy()} />
      {copyFailed ? (
        <span role="alert" className="text-body-sm text-danger-fg">
          Copy failed. Select the ID and copy it.
        </span>
      ) : null}
    </span>
  );
};
