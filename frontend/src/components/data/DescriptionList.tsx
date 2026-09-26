import type { ReactNode } from "react";

export type DescriptionItem = { label: string; value: ReactNode };

/** <dl> of label and value rows, for receipts and account details (DESIGN.md 10.3). */
export const DescriptionList = ({ items }: { items: DescriptionItem[] }) => (
  <dl className="divide-y divide-border">
    {items.map((item) => (
      <div key={item.label} className="grid grid-cols-1 gap-xs py-sm sm:grid-cols-[minmax(0,12rem)_1fr] sm:gap-md">
        <dt className="text-label-md text-fg-muted">{item.label}</dt>
        <dd className="text-body-md text-fg">{item.value}</dd>
      </div>
    ))}
  </dl>
);
