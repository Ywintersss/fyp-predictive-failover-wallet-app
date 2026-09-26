import type { HTMLAttributes } from "react";
import { cn } from "../../lib/cn";

export type CardProps = HTMLAttributes<HTMLElement> & { as?: "section" | "div" | "article" };

/** Surface, 1px decorative border, radius lg, padding md. No shadow (DESIGN.md 6 and 7). */
export const Card = ({ as: Tag = "section", className, ...rest }: CardProps) => (
  <Tag {...rest} className={cn("rounded-lg border border-border bg-surface p-md", className)} />
);
