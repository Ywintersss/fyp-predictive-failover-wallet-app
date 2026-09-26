import type { InputHTMLAttributes } from "react";
import { cn } from "../../lib/cn";

export type SwitchProps = Omit<InputHTMLAttributes<HTMLInputElement>, "type" | "role"> & { label: string };

/** A checkbox with role="switch" (DESIGN.md 10.2). */
export const Switch = ({ label, className, ...rest }: SwitchProps) => (
  <label className={cn("inline-flex min-h-control-md cursor-pointer items-center gap-sm text-body-md text-fg", className)}>
    <input {...rest} type="checkbox" role="switch" className="peer sr-only" />
    <span
      aria-hidden
      className="relative h-6 w-10 shrink-0 rounded-full border border-border-input bg-muted transition-colors duration-150 peer-checked:border-accent peer-checked:bg-accent peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-focus-ring after:absolute after:top-0.5 after:left-0.5 after:size-4 after:rounded-full after:bg-fg-muted after:transition-transform after:duration-150 peer-checked:after:translate-x-4 peer-checked:after:bg-on-accent"
    />
    {label}
  </label>
);
