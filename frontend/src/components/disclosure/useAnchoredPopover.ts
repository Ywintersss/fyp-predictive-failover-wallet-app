import { useEffect, useId, useRef } from "react";

/**
 * Places a popover under its invoker when it opens. The browser handles open, close,
 * Escape and light dismiss; this only positions it (CC-036).
 */
export const useAnchoredPopover = () => {
  const triggerRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const popoverId = useId();

  useEffect(() => {
    const popover = popoverRef.current;
    if (!popover) return undefined;
    const onToggle = (event: Event) => {
      const trigger = triggerRef.current;
      if (!trigger || !("newState" in event) || event.newState !== "open") return;
      const rect = trigger.getBoundingClientRect();
      popover.style.top = `${rect.bottom + 4}px`;
      popover.style.left = `${Math.max(8, Math.min(rect.left, window.innerWidth - popover.offsetWidth - 8))}px`;
    };
    popover.addEventListener("toggle", onToggle);
    return () => popover.removeEventListener("toggle", onToggle);
  }, []);

  return { triggerRef, popoverRef, popoverId };
};
