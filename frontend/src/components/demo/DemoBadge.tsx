import type { LucideIcon } from "lucide-react";
import { cn } from "../../lib/cn";

export type DemoBadgeSpec = { label: string; icon: LucideIcon; classes: string };

/**
 * The Status badge markup (DESIGN 10.3) for the demo chip kinds of DESIGN 10.8. A private copy
 * of StatusBadge's classes, because StatusBadge takes a closed set of kinds (CC-151).
 * Icon plus word, never colour alone (DESIGN 7.4).
 */
export const DemoBadge = ({ spec }: { spec: DemoBadgeSpec }) => {
  const { label, icon: Icon, classes } = spec;
  return (
    <span className={cn("inline-flex items-center gap-xs rounded-full px-sm py-0.5 text-label-sm", classes)}>
      <Icon aria-hidden className="size-3.5" />
      {label}
    </span>
  );
};
