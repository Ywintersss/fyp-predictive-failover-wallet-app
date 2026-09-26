import type { InputHTMLAttributes } from "react";
import { cn } from "../../lib/cn";

export type RadioProps = Omit<InputHTMLAttributes<HTMLInputElement>, "type"> & { label: string };

export const Radio = ({ label, className, ...rest }: RadioProps) => (
  <label className={cn("inline-flex min-h-control-md items-center gap-sm text-body-md text-fg", className)}>
    <input {...rest} type="radio" className="size-5 accent-accent" />
    {label}
  </label>
);
