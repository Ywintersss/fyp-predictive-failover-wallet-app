import { useEffect, useId, useRef, type ReactNode } from "react";

export type DialogProps = {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  footer?: ReactNode;
};

/**
 * Native <dialog> opened with showModal() (DESIGN.md 10.4). Escape closes it, focus returns
 * to the element that opened it, and it is never nested (DESIGN.md 13.9).
 */
export const Dialog = ({ open, onClose, title, children, footer }: DialogProps) => {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const returnFocusTo = useRef<HTMLElement | null>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      returnFocusTo.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  // Subscribe once and read the latest onClose from a ref. Re-subscribing when onClose
  // changes would leave a gap in which close() can fire with no listener attached.
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  });

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return undefined;
    // "close" fires for Escape, for close() and for form method="dialog".
    const handleClose = () => {
      returnFocusTo.current?.focus();
      returnFocusTo.current = null;
      onCloseRef.current();
    };
    dialog.addEventListener("close", handleClose);
    return () => dialog.removeEventListener("close", handleClose);
  }, []);

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      className="m-auto w-[min(100%-2rem,32rem)] rounded-lg border border-border bg-surface p-0 text-fg backdrop:bg-canvas/80"
    >
      <div className="flex flex-col gap-md p-md">
        <h2 id={titleId} className="text-headline-sm">
          {title}
        </h2>
        {children}
        {footer ? <div className="flex flex-wrap justify-end gap-sm">{footer}</div> : null}
      </div>
    </dialog>
  );
};
