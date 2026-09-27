import type { InputHTMLAttributes } from "react";
import { cn } from "../../lib/cn";

/** Text input look (DESIGN.md 10.2): height 44, radius md, border-input edge, surface fill. */
export const inputClasses =
  "h-control-md w-full rounded-md border border-border-input bg-surface px-sm text-body-md text-fg placeholder:text-fg-muted aria-invalid:border-danger-fg disabled:cursor-not-allowed disabled:opacity-50";

export type TextInputProps = Omit<InputHTMLAttributes<HTMLInputElement>, "type"> & {
  /** Never "number": money uses AmountInput (DESIGN.md 13.3). */
  type?: "text" | "search" | "email" | "date";
};

export const TextInput = ({ className, type = "text", ...rest }: TextInputProps) => (
  <input {...rest} type={type} className={cn(inputClasses, className)} />
);
