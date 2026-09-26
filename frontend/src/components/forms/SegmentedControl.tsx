import type { LucideIcon } from "lucide-react";

export type SegmentOption<T extends string> = { value: T; label: string; icon?: LucideIcon };

export type SegmentedControlProps<T extends string> = {
  legend: string;
  name: string;
  options: ReadonlyArray<SegmentOption<T>>;
  value: T;
  onChange: (value: T) => void;
};

/**
 * Radio group styled as a row of buttons (DESIGN.md 10.2). Native radios sharing a name
 * already move the selection with the arrow keys, so no key handling is added.
 */
export const SegmentedControl = <T extends string>({ legend, name, options, value, onChange }: SegmentedControlProps<T>) => (
  <fieldset className="inline-flex rounded-md border border-border-input bg-surface p-0.5">
    <legend className="sr-only">{legend}</legend>
    {options.map(({ value: optionValue, label, icon: Icon }) => (
      <label key={optionValue} className="relative">
        <input
          type="radio"
          name={name}
          value={optionValue}
          checked={value === optionValue}
          onChange={() => onChange(optionValue)}
          className="peer sr-only"
        />
        <span className="inline-flex h-control-md cursor-pointer items-center gap-xs rounded-sm px-sm text-label-md text-fg-muted transition-colors duration-150 hover:bg-muted peer-checked:bg-accent peer-checked:text-on-accent peer-checked:hover:bg-accent-hover peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-focus-ring">
          {Icon ? <Icon aria-hidden className="size-4" /> : null}
          {label}
        </span>
      </label>
    ))}
  </fieldset>
);
