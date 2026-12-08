import { NavLink } from "react-router";
import { cn } from "../lib/cn";

const LINKS = [
  { to: "/", label: "Home", end: true },
  { to: "/activity", label: "Activity", end: false },
  { to: "/notifications", label: "Notifications", end: false },
  { to: "/status", label: "Status", end: false },
  { to: "/demo", label: "Demo", end: false },
] as const;

/** SCREENS.md 3.1: Home, Activity, Notifications, Status, Demo. NavLink sets aria-current on the active one. */
export const MainNav = () => (
  <ul className="flex flex-col gap-xs sm:flex-row sm:gap-sm">
    {LINKS.map((link) => (
      <li key={link.to}>
        <NavLink
          to={link.to}
          end={link.end}
          className={({ isActive }) =>
            cn(
              "inline-flex h-control-md items-center rounded-md px-sm text-label-lg transition-colors duration-150",
              isActive ? "text-fg underline decoration-accent decoration-2 underline-offset-8" : "text-fg-muted hover:text-fg",
            )
          }
        >
          {link.label}
        </NavLink>
      </li>
    ))}
  </ul>
);
