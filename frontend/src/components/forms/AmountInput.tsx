import type { InputHTMLAttributes } from "react";
import { cn } from "../../lib/cn";
import { normaliseAmountInput } from "../../lib/money";
import { inputClasses } from "./TextInput";

export type AmountInputProps = Omit<InputHTMLAttributes<HTMLInputElement>, "type" | "value" | "onChange" | "inputMode"> & {
  value: string;
  onValueChange: (value: string) => void;
};

/**
 * Money input (DESIGN.md 10.2): text with a decimal keypad, never type=number.
 * "RM" is visual only. The value stays a string and is formatted to 2 decimals on blur.
 */
export const AmountInput = ({ value, onValueChange, onBlur, className, ...rest }: AmountInputProps) => (
  <div className={cn("relative", className)}>
    <span aria-hidden className="pointer-events-none absolute inset-y-0 left-sm flex items-center text-body-md text-fg-muted">
      RM
    </span>
    <input
      {...rest}
      type="text"
      inputMode="decimal"
      autoComplete="off"
      value={value}
      onChange={(event) => onValueChange(event.target.value)}
      onBlur={(event) => {
        onValueChange(normaliseAmountInput(event.target.value));
        onBlur?.(event);
      }}
      className={cn(inputClasses, "pl-control-sm text-right tabular-nums")}
    />
  </div>
);
