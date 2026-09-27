import { ArrowDownLeft, ArrowUpRight, Ban, CircleCheck, CircleHelp, CircleX, Plus, type LucideIcon } from "lucide-react";
import { cn } from "../../lib/cn";

export type StatusKind = "sent" | "received" | "topup" | "failed" | "unknown" | "not_sent" | "completed";

const STATUS: Record<StatusKind, { label: string; icon: LucideIcon; classes: string }> = {
  sent: { label: "Sent", icon: ArrowUpRight, classes: "bg-muted text-fg" },
  received: { label: "Received", icon: ArrowDownLeft, classes: "bg-muted text-fg" },
  topup: { label: "Top-up", icon: Plus, classes: "bg-info-bg text-info-fg" },
  failed: { label: "Failed", icon: CircleX, classes: "bg-danger-bg text-danger-fg" },
  unknown: { label: "Unknown", icon: CircleHelp, classes: "bg-warning-bg text-warning-fg" },
  not_sent: { label: "Not sent", icon: Ban, classes: "bg-muted text-fg" },
  completed: { label: "Completed", icon: CircleCheck, classes: "bg-success-bg text-success-fg" },
};

/** Icon plus word, never colour alone (DESIGN.md 7.4 and 10.3). */
export const StatusBadge = ({ kind }: { kind: StatusKind }) => {
  const { label, icon: Icon, classes } = STATUS[kind];
  return (
    <span className={cn("inline-flex items-center gap-xs rounded-full px-sm py-0.5 text-label-sm", classes)}>
      <Icon aria-hidden className="size-3.5" />
      {label}
    </span>
  );
};
