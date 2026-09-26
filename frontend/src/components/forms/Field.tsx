import { CircleAlert } from "lucide-react";
import { useId, type ReactNode } from "react";
import { cn } from "../../lib/cn";

export type FieldControlProps = { id: string; "aria-describedby"?: string; "aria-invalid"?: true };

export type FieldProps = {
  label: string;
  helper?: ReactNode;
  /** Replaces the helper and marks the control invalid (DESIGN.md 10.2). */
  error?: string;
  children: (control: FieldControlProps) => ReactNode;
  className?: string;
};

export const Field = ({ label, helper, error, children, className }: FieldProps) => {
  const id = useId();
  const noteId = `${id}-note`;
  const hasNote = Boolean(error ?? helper);
  return (
    <div className={cn("flex flex-col gap-xs", className)}>
      <label htmlFor={id} className="text-label-md text-fg">
        {label}
      </label>
      {children({ id, "aria-describedby": hasNote ? noteId : undefined, "aria-invalid": error ? true : undefined })}
      {error ? (
        <p id={noteId} className="flex items-start gap-xs text-body-sm text-danger-fg">
          <CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
          <span>{error}</span>
        </p>
      ) : helper ? (
        <p id={noteId} className="text-body-sm text-fg-muted">
          {helper}
        </p>
      ) : null}
    </div>
  );
};
