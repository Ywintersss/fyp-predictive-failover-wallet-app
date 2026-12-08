import { FlaskConical } from "lucide-react";
import { Link } from "react-router";

/** Info banner while a demo run is in progress, on every route but /demo (DESIGN.md 10.7, SCREENS.md 3). */
export const DemoRunBanner = () => (
  <div role="status" className="bg-info-bg text-info-fg">
    <div className="mx-auto flex max-w-table items-start gap-sm px-md py-sm">
      <FlaskConical aria-hidden className="mt-0.5 size-5 shrink-0" />
      <p className="text-body-md">
        <span>A demo run is in progress. Transfers may fail or time out while the fault is on.</span>{" "}
        {/* The link keeps the banner's info colour: an accent link on the info surface is not a tested pair. */}
        <Link to="/demo" className="underline underline-offset-2">
          Open the demo console
        </Link>
      </p>
    </div>
  </div>
);
