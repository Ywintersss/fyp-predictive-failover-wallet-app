import { Menu } from "lucide-react";
import type { ReactNode } from "react";

export type AppShellProps = {
  brand: ReactNode;
  nav: ReactNode;
  accountPicker: ReactNode;
  notifications: ReactNode;
  themeToggle: ReactNode;
  /** Run-lock, then connection-lost (SCREENS.md 3.2). */
  banners?: ReactNode;
  children: ReactNode;
};

/**
 * Header with app name, navigation, account picker, bell and theme toggle; banners directly
 * under it (DESIGN.md 10.6). Under 640px the navigation moves into a <details> menu (SCREENS.md 3.4).
 */
export const AppShell = ({ brand, nav, accountPicker, notifications, themeToggle, banners, children }: AppShellProps) => (
  <div className="flex min-h-dvh flex-col bg-canvas">
    <header className="border-b border-border bg-surface">
      <div className="mx-auto flex max-w-table flex-wrap items-center gap-md px-md py-sm">
        <div className="text-label-lg text-fg">{brand}</div>
        <nav aria-label="Main" className="hidden sm:block">
          {nav}
        </nav>
        <details className="relative sm:hidden">
          <summary className="flex size-control-md cursor-pointer list-none items-center justify-center rounded-md hover:bg-muted [&::-webkit-details-marker]:hidden">
            <Menu aria-hidden className="size-5" />
            <span className="sr-only">Menu</span>
          </summary>
          <nav aria-label="Main" className="absolute left-0 z-20 mt-xs rounded-md border border-border bg-surface p-sm">
            {nav}
          </nav>
        </details>
        <div className="ml-auto flex flex-wrap items-center gap-sm">
          {accountPicker}
          {notifications}
          {themeToggle}
        </div>
      </div>
    </header>
    {banners ? <div className="flex flex-col">{banners}</div> : null}
    <main className="mx-auto w-full max-w-table flex-1 px-md py-lg">{children}</main>
  </div>
);
