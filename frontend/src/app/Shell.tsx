import { Link, Outlet, useLocation } from "react-router";
import { ThemeToggle } from "../components/actions/ThemeToggle";
import { ConnectionLostBanner } from "../components/failover/ConnectionLostBanner";
import { DemoRunBanner } from "../components/failover/DemoRunBanner";
import { RunLockBanner } from "../components/failover/RunLockBanner";
import { AppShell } from "../components/layout/AppShell";
import { flags } from "../config";
import { DevToolbar } from "../dev/DevToolbar";
import { AccountSwitcher } from "./AccountSwitcher";
import { useConnectionLost } from "./connection";
import { MainNav } from "./MainNav";
import { NotificationBell } from "./NotificationBell";
import { useRunStatus } from "./runStatus";

/**
 * Banners under the header in order: run lock, demo run, then connection lost (SCREENS.md 3).
 * Run lock and demo run never show together: RunStatusProvider sets at most one of the two.
 */
const Banners = () => {
  const lost = useConnectionLost();
  const run = useRunStatus();
  const { pathname } = useLocation();
  return (
    <>
      {run.running ? <RunLockBanner endsAt={run.endsAt} /> : null}
      {run.demoRunning && pathname !== "/demo" ? <DemoRunBanner /> : null}
      {lost ? <ConnectionLostBanner /> : null}
    </>
  );
};

/** Global shell (SCREENS.md 3). The dev toolbar appears only with the mock API (SCREENS.md 2.3). */
export const Shell = () => (
  <>
    <AppShell
      brand={
        <Link to="/" className="text-label-lg text-fg">
          Wallet
        </Link>
      }
      nav={<MainNav />}
      accountPicker={<AccountSwitcher />}
      notifications={<NotificationBell />}
      themeToggle={<ThemeToggle />}
      banners={<Banners />}
    >
      <Outlet />
    </AppShell>
    {flags.mock ? <DevToolbar /> : null}
  </>
);
