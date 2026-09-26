import { ChevronDown } from "lucide-react";
import type { SelectHTMLAttributes } from "react";
import { cn } from "../../lib/cn";
import { inputClasses } from "./TextInput";

/** Native select with a styled edge and chevron only (DESIGN.md 10.2). */
export const Select = ({ className, children, ...rest }: SelectHTMLAttributes<HTMLSelectElement>) => (
  <div className={cn("relative", className)}>
    <select {...rest} className={cn(inputClasses, "appearance-none pr-control-sm")}>
      {children}
    </select>
    <ChevronDown aria-hidden className="pointer-events-none absolute top-1/2 right-sm size-4 -translate-y-1/2 text-fg-muted" />
  </div>
);
