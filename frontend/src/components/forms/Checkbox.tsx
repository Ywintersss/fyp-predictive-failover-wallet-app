import type { InputHTMLAttributes } from "react";
import { cn } from "../../lib/cn";

export type CheckboxProps = Omit<InputHTMLAttributes<HTMLInputElement>, "type"> & { label: string };

export const Checkbox = ({ label, className, ...rest }: CheckboxProps) => (
  <label className={cn("inline-flex min-h-control-md items-center gap-sm text-body-md text-fg", className)}>
    <input {...rest} type="checkbox" className="size-5 accent-accent" />
    {label}
  </label>
);
