import { useId, useRef, type KeyboardEvent, type ReactNode } from "react";
import { cn } from "../../lib/cn";

export type TabItem = { id: string; label: string; panel: ReactNode };

export type TabsProps = { label: string; items: TabItem[]; value: string; onChange: (id: string) => void };

/** role="tablist" with a roving tabindex; arrow keys move, one panel visible (DESIGN.md 10.4). */
export const Tabs = ({ label, items, value, onChange }: TabsProps) => {
  const baseId = useId();
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const activeIndex = Math.max(0, items.findIndex((item) => item.id === value));

  const moveTo = (index: number) => {
    const count = items.length;
    if (count === 0) return;
    const target = (index + count) % count;
    const item = items[target];
    if (!item) return;
    onChange(item.id);
    tabRefs.current[target]?.focus();
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const keys: Record<string, number> = {
      ArrowRight: activeIndex + 1,
      ArrowLeft: activeIndex - 1,
      Home: 0,
      End: items.length - 1,
    };
    const next = keys[event.key];
    if (next === undefined) return;
    event.preventDefault();
    moveTo(next);
  };

  const active = items[activeIndex];
  const tabId = (id: string) => `${baseId}-tab-${id}`;
  const panelId = (id: string) => `${baseId}-panel-${id}`;

  return (
    <div>
      <div role="tablist" aria-label={label} onKeyDown={onKeyDown} className="flex gap-xs overflow-x-auto border-b border-border">
        {items.map((item, index) => {
          const selected = index === activeIndex;
          return (
            <button
              key={item.id}
              ref={(element) => {
                tabRefs.current[index] = element;
              }}
              type="button"
              role="tab"
              id={tabId(item.id)}
              aria-selected={selected}
              aria-controls={panelId(item.id)}
              tabIndex={selected ? 0 : -1}
              onClick={() => onChange(item.id)}
              className={cn(
                "-mb-px h-control-md shrink-0 border-b-2 px-sm text-label-lg transition-colors duration-150",
                selected ? "border-accent text-fg" : "border-transparent text-fg-muted hover:text-fg",
              )}
            >
              {item.label}
            </button>
          );
        })}
      </div>
      {active ? (
        <div role="tabpanel" id={panelId(active.id)} aria-labelledby={tabId(active.id)} tabIndex={0} className="pt-md">
          {active.panel}
        </div>
      ) : null}
    </div>
  );
};
