import { cn } from "../../lib/cn";
import { formatMoney, formatSignedMoney } from "../../lib/money";

/** Signed, tabular amount (DESIGN.md 7.6 and 10.3). The sign carries the meaning; colour only supports it. */
export const AmountText = ({ amount, direction, className }: { amount: string; direction?: "in" | "out"; className?: string }) => (
  <span className={cn("tabular-nums", direction === "in" && "text-success-fg", className)}>
    {direction ? formatSignedMoney(amount, direction === "in" ? "+" : "-") : formatMoney(amount)}
  </span>
);
