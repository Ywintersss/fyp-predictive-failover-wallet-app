import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "../actions/Button";

export type PaginationProps = {
  hasPrevious: boolean;
  hasNext: boolean;
  onPrevious: () => void;
  onNext: () => void;
  /** Disables both buttons, with one line saying why (the read freeze, CC-066). */
  disabledReason?: string;
};

/** Previous and Next only; history uses cursor pagination (DESIGN.md 10.6). */
export const Pagination = ({ hasPrevious, hasNext, onPrevious, onNext, disabledReason }: PaginationProps) => {
  const blocked = disabledReason !== undefined;
  return (
    <nav aria-label="Pagination" className="flex flex-col gap-xs pt-md">
      <div className="flex justify-between gap-sm">
        <Button variant="secondary" disabled={blocked || !hasPrevious} onClick={onPrevious}>
          <ChevronLeft aria-hidden className="size-4" />
          Previous
        </Button>
        <Button variant="secondary" disabled={blocked || !hasNext} onClick={onNext}>
          Next
          <ChevronRight aria-hidden className="size-4" />
        </Button>
      </div>
      {blocked ? <p className="text-body-sm text-fg-muted">{disabledReason}</p> : null}
    </nav>
  );
};
