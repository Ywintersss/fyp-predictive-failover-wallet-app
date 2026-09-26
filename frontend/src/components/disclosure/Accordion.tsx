import { ChevronDown } from "lucide-react";
import type { ReactNode } from "react";

/** Native <details> and <summary> (DESIGN.md 10.4). */
export const Accordion = ({ summary, children, defaultOpen = false }: { summary: ReactNode; children: ReactNode; defaultOpen?: boolean }) => (
  <details open={defaultOpen} className="group rounded-lg border border-border bg-surface">
    <summary className="flex min-h-control-md cursor-pointer list-none items-center justify-between gap-sm px-md text-label-lg text-fg [&::-webkit-details-marker]:hidden">
      {summary}
      <ChevronDown aria-hidden className="size-4 shrink-0 transition-transform duration-150 group-open:rotate-180" />
    </summary>
    <div className="px-md pb-md text-body-md text-fg">{children}</div>
  </details>
);
