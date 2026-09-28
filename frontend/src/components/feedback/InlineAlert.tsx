import { CircleAlert, CircleCheck, Info, TriangleAlert, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "../../lib/cn";

export type AlertVariant = "info" | "success" | "warning" | "danger";

const VARIANTS: Record<AlertVariant, { icon: LucideIcon; classes: string }> = {
  info: { icon: Info, classes: "bg-info-bg text-info-fg" },
  success: { icon: CircleCheck, classes: "bg-success-bg text-success-fg" },
  warning: { icon: TriangleAlert, classes: "bg-warning-bg text-warning-fg" },
  danger: { icon: CircleAlert, classes: "bg-danger-bg text-danger-fg" },
};

export type InlineAlertProps = {
  variant: AlertVariant;
  title: string;
  children?: ReactNode;
  actions?: ReactNode;
  /** role="alert", only for errors that appear after an action (DESIGN.md 10.5). */
  announce?: boolean;
};

/** Moves focus to the first alert heading inside root, for an outcome that replaced a form (CC-067). */
export const focusAlertTitle = (root: HTMLElement | null): void => {
  root?.querySelector<HTMLElement>("[data-alert-title]")?.focus();
};

/** Tint background, icon plus heading plus body (DESIGN.md 10.5). */
export const InlineAlert = ({ variant, title, children, actions, announce = false }: InlineAlertProps) => {
  const { icon: Icon, classes } = VARIANTS[variant];
  return (
    <div role={announce ? "alert" : undefined} className={cn("flex gap-sm rounded-lg p-md", classes)}>
      <Icon aria-hidden className="mt-0.5 size-5 shrink-0" />
      <div className="flex min-w-0 flex-col gap-xs">
        <p data-alert-title tabIndex={-1} className="text-label-lg outline-none">
          {title}
        </p>
        {children ? <div className="text-body-md text-fg">{children}</div> : null}
        {actions ? <div className="flex flex-wrap gap-sm pt-xs">{actions}</div> : null}
      </div>
    </div>
  );
};
