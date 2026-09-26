import { cn } from "../../lib/cn";

/** bg-muted block sized like its content. Pulses only when motion is allowed (DESIGN.md 8.2). */
export const Skeleton = ({ className }: { className?: string }) => (
  <span aria-hidden className={cn("block rounded-sm bg-muted motion-safe:animate-pulse", className)} />
);
