import { middleTruncate } from "../../lib/ids";
import { CopyIdButton } from "./CopyIdButton";

/**
 * JetBrains Mono ID with middle truncation and a copy button (DESIGN.md 10.3).
 * The full ID is in the title and in screen-reader text.
 */
export const IdText = ({ id, name }: { id: string; name: string }) => {
  return (
    <span className="inline-flex flex-wrap items-center gap-xs">
      <span className="font-mono text-mono-sm text-fg">
        <span aria-hidden title={id}>
          {middleTruncate(id)}
        </span>
        <span className="sr-only">{id}</span>
      </span>
      <CopyIdButton id={id} name={name} />
    </span>
  );
};
