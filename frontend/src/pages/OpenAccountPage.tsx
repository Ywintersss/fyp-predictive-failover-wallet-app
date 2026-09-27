import { useLocation } from "react-router";
import { isNeedsAccountState } from "../app/RequireAccount";
import { InlineAlert } from "../components/feedback/InlineAlert";
import { PageHeader } from "../components/layout/PageHeader";

/** SCREENS.md 4.7. */
export const OpenAccountPage = () => {
  const location = useLocation();
  return (
    <div className="mx-auto flex max-w-form flex-col gap-md">
      <PageHeader title="Open account" />
      {isNeedsAccountState(location.state) ? <InlineAlert variant="info" title="Pick an account or open a new one." /> : null}
    </div>
  );
};
