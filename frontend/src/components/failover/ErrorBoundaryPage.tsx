import { RotateCw } from "lucide-react";
import { Button, buttonClasses } from "../actions/Button";

export type ErrorBoundaryPageProps = {
  error: unknown;
  onReload?: () => void;
  homeHref?: string;
  /** Debug mode only (SCREENS.md 2.3). */
  showDetail?: boolean;
  /** h2 when previewed inside another page, so the page keeps one h1. */
  titleAs?: "h1" | "h2";
};

const toError = (error: unknown): Error => (error instanceof Error ? error : new Error(String(error)));

/** Full-page fallback: "This page stopped working." with Reload and Go to home (DESIGN.md 10.7). */
export const ErrorBoundaryPage = ({
  error,
  onReload = () => window.location.reload(),
  homeHref = "/",
  showDetail = false,
  titleAs: Title = "h1",
}: ErrorBoundaryPageProps) => {
  const normalised = toError(error);
  return (
    <section className="mx-auto flex max-w-form flex-col items-start gap-md py-xl">
      <Title className="text-headline-sm text-fg">This page stopped working.</Title>
      <div className="flex flex-wrap gap-sm">
        <Button onClick={onReload}>
          <RotateCw aria-hidden className="size-4" />
          Reload
        </Button>
        <a href={homeHref} className={buttonClasses("secondary")}>
          Go to home
        </a>
      </div>
      {showDetail ? (
        <details className="w-full rounded-lg border border-border bg-surface p-md">
          <summary className="cursor-pointer text-label-md text-fg">Error detail</summary>
          <pre className="mt-sm overflow-x-auto font-mono text-mono-sm whitespace-pre-wrap text-fg">
            {`${normalised.name}: ${normalised.message}\n${normalised.stack ?? ""}`}
          </pre>
        </details>
      ) : null}
    </section>
  );
};
