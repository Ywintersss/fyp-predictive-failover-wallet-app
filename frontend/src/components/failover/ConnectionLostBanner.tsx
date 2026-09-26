import { WifiOff } from "lucide-react";

/** Warning banner after a failed read; cleared by the next successful read (DESIGN.md 10.7). */
export const ConnectionLostBanner = () => (
  <div role="status" className="bg-warning-bg text-warning-fg">
    <div className="mx-auto flex max-w-table items-start gap-sm px-md py-sm">
      <WifiOff aria-hidden className="mt-0.5 size-5 shrink-0" />
      <p className="text-body-md">Can't reach the wallet service. Showing the last data received.</p>
    </div>
  </div>
);
