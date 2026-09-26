import type { LucideIcon } from "lucide-react";
import type { ButtonHTMLAttributes } from "react";
import { cn } from "../../lib/cn";

export type IconButtonProps = Omit<ButtonHTMLAttributes<HTMLButtonElement>, "aria-label" | "children"> & {
  /** Required accessible name (DESIGN.md 10.1). */
  label: string;
  icon: LucideIcon;
};

/** At least 44 by 44 (DESIGN.md 10.1). */
export const IconButton = ({ label, icon: Icon, className, type = "button", ...rest }: IconButtonProps) => (
  <button
    {...rest}
    type={type}
    aria-label={label}
    className={cn(
      "inline-flex size-control-md shrink-0 items-center justify-center rounded-md text-fg transition-colors duration-150 hover:bg-muted disabled:cursor-not-allowed disabled:opacity-50",
      className,
    )}
  >
    <Icon aria-hidden className="size-5" />
  </button>
);
