import type { ReactNode } from "react";

/** One line saying what is missing, one action if there is an obvious next step (DESIGN.md 10.5). */
export const EmptyState = ({ message, action }: { message: string; action?: ReactNode }) => (
  <div className="flex flex-col items-start gap-sm py-lg">
    <p className="text-body-md text-fg-muted">{message}</p>
    {action}
  </div>
);
