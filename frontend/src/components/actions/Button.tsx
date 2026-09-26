import { useId, type ButtonHTMLAttributes, type MouseEvent } from "react";
import { cn } from "../../lib/cn";
import { Spinner } from "../feedback/Spinner";

export type ButtonVariant = "primary" | "secondary" | "ghost" | "danger" | "link";
export type ButtonSize = "sm" | "md";

const VARIANTS: Record<ButtonVariant, string> = {
  primary: "bg-accent text-on-accent hover:bg-accent-hover active:bg-accent-pressed",
  secondary: "border border-border-input bg-surface text-fg hover:bg-muted",
  ghost: "bg-transparent text-fg hover:bg-muted",
  danger: "bg-danger-fill text-on-danger hover:opacity-90",
  link: "bg-transparent text-accent-text underline underline-offset-2",
};

const SIZES: Record<ButtonSize, string> = {
  md: "h-control-md px-sm text-label-lg",
  sm: "h-control-sm px-sm text-label-md",
};

/** Shared classes so links styled as buttons (for example "Go to home") match exactly. */
export const buttonClasses = (variant: ButtonVariant = "primary", size: ButtonSize = "md"): string =>
  cn(
    "inline-flex items-center justify-center gap-xs rounded-md whitespace-nowrap transition-colors duration-150",
    "disabled:cursor-not-allowed disabled:opacity-50",
    VARIANTS[variant],
    variant === "link" ? "px-0" : SIZES[size],
  );

export type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: ButtonVariant;
  size?: ButtonSize;
  /** Shows a spinner before the label, keeps the width and ignores clicks (DESIGN.md 10.1). */
  loading?: boolean;
  /** Short line under a disabled button saying why (DESIGN.md 10.1). */
  disabledReason?: string;
};

export const Button = ({
  variant = "primary",
  size = "md",
  loading = false,
  disabledReason,
  disabled,
  className,
  children,
  onClick,
  type = "button",
  ...rest
}: ButtonProps) => {
  const reasonId = useId();
  const showReason = Boolean(disabled && disabledReason);
  const handleClick = (event: MouseEvent<HTMLButtonElement>) => {
    if (loading) {
      event.preventDefault();
      return;
    }
    onClick?.(event);
  };
  const button = (
    <button
      {...rest}
      type={type}
      disabled={disabled}
      aria-busy={loading || undefined}
      aria-describedby={showReason ? reasonId : rest["aria-describedby"]}
      onClick={handleClick}
      className={cn(buttonClasses(variant, size), className)}
    >
      {loading ? <Spinner /> : null}
      {children}
    </button>
  );
  if (!showReason) return button;
  return (
    <span className="inline-flex flex-col items-start gap-xs">
      {button}
      <span id={reasonId} className="text-body-sm text-fg-muted">
        {disabledReason}
      </span>
    </span>
  );
};
