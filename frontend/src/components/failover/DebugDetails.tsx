import { useState } from "react";
import { flags } from "../../config";
import type { ErrorKind, RequestDebug } from "../../lib/api";
import { Button } from "../actions/Button";
import { useToast } from "../feedback/Toast";

const KIND_LABEL: Record<Exclude<ErrorKind, "envelope">, string> = {
  timeout: "timeout",
  network: "network",
  unparseable: "unparseable body",
  id_mismatch: "response ID did not match",
};

const kindLabel = ({ kind, code }: RequestDebug): string => {
  if (kind === null) return "None";
  return kind === "envelope" ? `envelope code ${code ?? "unknown"}` : KIND_LABEL[kind];
};

/**
 * Debug block under failed, unknown and rejected outcomes (SCREENS.md 2.3). Debug builds only:
 * prod shows just the user-facing text and the transaction ID.
 */
export const DebugDetails = ({ debug, enabled = flags.debug }: { debug: RequestDebug; enabled?: boolean }) => {
  const toast = useToast();
  const [copyFailed, setCopyFailed] = useState(false);
  if (!enabled) return null;

  const rows: Array<[string, string]> = [
    ["Request", `${debug.method} ${debug.path}`],
    ["HTTP status", debug.status === null ? "No response" : String(debug.status)],
    ["Error kind", kindLabel(debug)],
    ["Request ID", debug.requestId ?? "None"],
    ["Transaction ID", debug.transactionId ?? "None"],
    // A success for another ID: show both, so the mismatch can be read off directly (CC-050).
    ...(debug.kind === "id_mismatch"
      ? ([
          ["Sent ID", debug.transactionId ?? "None"],
          ["Returned ID", debug.returnedId ?? "None"],
        ] satisfies Array<[string, string]>)
      : []),
    ["Elapsed", `${debug.elapsedMs} ms`],
    ["Started (UTC)", debug.startedAtUtc],
  ];

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(JSON.stringify(debug, null, 2));
      setCopyFailed(false);
      toast.show("Debug detail copied");
    } catch (error) {
      console.error("Copying debug detail failed", error);
      setCopyFailed(true);
    }
  };

  return (
    <details className="rounded-lg border border-border bg-surface p-md">
      <summary className="cursor-pointer text-label-md text-fg">Debug detail</summary>
      <dl className="mt-sm grid grid-cols-[auto_1fr] gap-x-md gap-y-xs text-body-sm">
        {rows.map(([label, value]) => (
          <div key={label} className="contents">
            <dt className="text-fg-muted">{label}</dt>
            <dd className="font-mono text-mono-sm break-all text-fg">{value}</dd>
          </div>
        ))}
      </dl>
      <div className="mt-sm flex flex-wrap items-center gap-sm">
        <Button variant="secondary" size="sm" onClick={() => void copy()}>
          Copy as JSON
        </Button>
        {copyFailed ? (
          <span role="alert" className="text-body-sm text-danger-fg">
            Copy failed. Select the text and copy it.
          </span>
        ) : null}
      </div>
    </details>
  );
};
