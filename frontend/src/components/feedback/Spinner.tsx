import { LoaderCircle } from "lucide-react";
import { cn } from "../../lib/cn";

/** Inline spinner for buttons and small areas only (DESIGN.md 10.5). */
export const Spinner = ({ label, className }: { label?: string; className?: string }) => (
  <LoaderCircle
    role={label ? "img" : undefined}
    aria-label={label}
    aria-hidden={label ? undefined : true}
    className={cn("size-4 shrink-0 motion-safe:animate-spin", className)}
  />
);
