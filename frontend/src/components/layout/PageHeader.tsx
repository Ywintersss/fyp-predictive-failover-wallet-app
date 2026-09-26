import type { ReactNode } from "react";

/** headline-sm title, optional one-line description, optional single primary action (DESIGN.md 10.6). */
export const PageHeader = ({ title, description, action }: { title: string; description?: string; action?: ReactNode }) => (
  <div className="flex flex-wrap items-start justify-between gap-md pb-lg">
    <div className="flex flex-col gap-xs">
      <h1 className="text-headline-sm text-fg">{title}</h1>
      {description ? <p className="text-body-md text-fg-muted">{description}</p> : null}
    </div>
    {action}
  </div>
);
