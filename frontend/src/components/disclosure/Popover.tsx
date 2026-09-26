import type { ReactNode } from "react";
import { buttonClasses } from "../actions/Button";
import { useAnchoredPopover } from "./useAnchoredPopover";

/** Generic popover using the popover attribute (DESIGN.md 10.4). */
export const Popover = ({ label, children }: { label: string; children: ReactNode }) => {
  const { triggerRef, popoverRef, popoverId } = useAnchoredPopover();
  return (
    <>
      <button ref={triggerRef} type="button" popoverTarget={popoverId} className={buttonClasses("ghost")}>
        {label}
      </button>
      <div ref={popoverRef} id={popoverId} popover="auto" className="fixed inset-auto m-0 max-w-[20rem] rounded-md border border-border bg-surface p-md text-body-md text-fg">
        {children}
      </div>
    </>
  );
};
