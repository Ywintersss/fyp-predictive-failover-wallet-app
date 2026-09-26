import { ChevronDown } from "lucide-react";
import { buttonClasses } from "../actions/Button";
import { useAnchoredPopover } from "./useAnchoredPopover";

export type MenuItem = { label: string; onSelect: () => void };

const popoverClasses = "fixed inset-auto m-0 min-w-48 rounded-md border border-border bg-surface p-xs text-fg";

/** popover attribute on the menu, button as the invoker (DESIGN.md 10.4). A list of buttons, not role="menu". */
export const DropdownMenu = ({ label, items }: { label: string; items: MenuItem[] }) => {
  const { triggerRef, popoverRef, popoverId } = useAnchoredPopover();
  const select = (item: MenuItem) => {
    popoverRef.current?.hidePopover?.();
    item.onSelect();
  };
  return (
    <>
      <button ref={triggerRef} type="button" popoverTarget={popoverId} className={buttonClasses("secondary")}>
        {label}
        <ChevronDown aria-hidden className="size-4" />
      </button>
      <div ref={popoverRef} id={popoverId} popover="auto" className={popoverClasses}>
        <ul className="flex flex-col">
          {items.map((item) => (
            <li key={item.label}>
              <button
                type="button"
                onClick={() => select(item)}
                className="flex h-control-md w-full items-center rounded-sm px-sm text-left text-body-md text-fg hover:bg-muted"
              >
                {item.label}
              </button>
            </li>
          ))}
        </ul>
      </div>
    </>
  );
};
