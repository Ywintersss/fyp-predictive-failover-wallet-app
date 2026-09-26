import { CircleAlert } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "../../lib/cn";
import { Skeleton } from "../feedback/Skeleton";

export type Column<T> = { key: string; header: string; cell: (row: T) => ReactNode; align?: "left" | "right" };

export type DataTableProps<T> = {
  caption: string;
  columns: Column<T>[];
  rows: T[];
  rowKey: (row: T) => string;
  state: "loading" | "error" | "ready";
  emptyMessage: string;
  errorMessage?: string;
  skeletonRows?: number;
};

/** Real <table> with loading, empty and error states (DESIGN.md 10.3). */
export const DataTable = <T,>({
  caption,
  columns,
  rows,
  rowKey,
  state,
  emptyMessage,
  errorMessage = "Can't load this list. Try again in a moment.",
  skeletonRows = 3,
}: DataTableProps<T>) => {
  const alignClass = (align: Column<T>["align"]) => (align === "right" ? "text-right" : "text-left");
  const messageRow = (content: ReactNode) => (
    <tr>
      <td colSpan={columns.length} className="px-sm py-md text-body-md text-fg-muted">
        {content}
      </td>
    </tr>
  );
  return (
    <div className="overflow-x-auto rounded-lg border border-border bg-surface">
      <table aria-busy={state === "loading" || undefined} className="w-full border-collapse text-body-md">
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr className="border-b border-border">
            {columns.map((column) => (
              <th key={column.key} scope="col" className={cn("px-sm py-sm text-label-md text-fg-muted", alignClass(column.align))}>
                {column.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {state === "loading"
            ? Array.from({ length: skeletonRows }, (_, index) => (
                <tr key={index} className="border-b border-border last:border-b-0">
                  {columns.map((column) => (
                    <td key={column.key} className="px-sm py-sm">
                      <Skeleton className="h-5 w-full" />
                    </td>
                  ))}
                </tr>
              ))
            : state === "error"
              ? messageRow(
                  <span className="flex items-center gap-xs text-danger-fg">
                    <CircleAlert aria-hidden className="size-4 shrink-0" />
                    {errorMessage}
                  </span>,
                )
              : rows.length === 0
                ? messageRow(emptyMessage)
                : rows.map((row) => (
                    <tr key={rowKey(row)} className="border-b border-border transition-colors duration-150 last:border-b-0 hover:bg-muted">
                      {columns.map((column) => (
                        <td key={column.key} className={cn("px-sm py-sm text-fg", alignClass(column.align))}>
                          {column.cell(row)}
                        </td>
                      ))}
                    </tr>
                  ))}
        </tbody>
      </table>
    </div>
  );
};
