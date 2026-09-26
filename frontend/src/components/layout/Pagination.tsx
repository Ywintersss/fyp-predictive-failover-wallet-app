import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "../actions/Button";

export type PaginationProps = { hasPrevious: boolean; hasNext: boolean; onPrevious: () => void; onNext: () => void };

/** Previous and Next only; history uses cursor pagination (DESIGN.md 10.6). */
export const Pagination = ({ hasPrevious, hasNext, onPrevious, onNext }: PaginationProps) => (
  <nav aria-label="Pagination" className="flex justify-between gap-sm pt-md">
    <Button variant="secondary" disabled={!hasPrevious} onClick={onPrevious}>
      <ChevronLeft aria-hidden className="size-4" />
      Previous
    </Button>
    <Button variant="secondary" disabled={!hasNext} onClick={onNext}>
      Next
      <ChevronRight aria-hidden className="size-4" />
    </Button>
  </nav>
);
