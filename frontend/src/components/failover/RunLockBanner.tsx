import { Lock } from "lucide-react";
import { Timestamp } from "../data/Timestamp";

/** Info banner while an experiment run is active (DESIGN.md 10.7, SCREENS.md 1.6). */
export const RunLockBanner = ({ endsAt }: { endsAt: string | null }) => (
  <div role="status" className="bg-info-bg text-info-fg">
    <div className="mx-auto flex max-w-table items-start gap-sm px-md py-sm">
      <Lock aria-hidden className="mt-0.5 size-5 shrink-0" />
      <p className="text-body-md">
        An experiment run is in progress. Sending and live updates are paused until it ends
        {endsAt ? (
          <>
            {" at "}
            <Timestamp iso={endsAt} />
          </>
        ) : null}
        .
      </p>
    </div>
  </div>
);
