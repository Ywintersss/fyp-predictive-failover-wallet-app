import { cloneElement, useId, type ReactElement } from "react";

/**
 * Supplementary hint on hover and focus (DESIGN.md 10.4). Never the only place important
 * information lives. CSS only; the text is always in the DOM as the trigger's description.
 */
export const Tooltip = ({ content, children }: { content: string; children: ReactElement<{ "aria-describedby"?: string }> }) => {
  const id = useId();
  return (
    <span className="group relative inline-flex">
      {cloneElement(children, { "aria-describedby": id })}
      <span
        role="tooltip"
        id={id}
        className="pointer-events-none invisible absolute bottom-full left-1/2 z-10 mb-xs w-max max-w-[16rem] -translate-x-1/2 rounded-sm bg-fg px-sm py-xs text-body-sm text-canvas opacity-0 transition-opacity duration-150 group-focus-within:visible group-focus-within:opacity-100 group-hover:visible group-hover:opacity-100"
      >
        {content}
      </span>
    </span>
  );
};
