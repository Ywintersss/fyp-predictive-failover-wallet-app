import { lazy, Suspense } from "react";
import type { RouteObject } from "react-router";
import { RequireAccount } from "./app/RequireAccount";
import { RouteError } from "./app/RouteError";
import { Shell } from "./app/Shell";
import { HomePage } from "./pages/HomePage";
import { SendPage } from "./pages/SendPage";
import { TopUpPage } from "./pages/TopUpPage";
import { ActivityPage } from "./pages/ActivityPage";
import { ReceiptPage } from "./pages/ReceiptPage";
import { NotificationsPage } from "./pages/NotificationsPage";
import { StatusPage } from "./pages/StatusPage";
import { DemoPage } from "./pages/DemoPage";
import { NotFoundPage } from "./pages/NotFoundPage";
import { OpenAccountPage } from "./pages/OpenAccountPage";

// Critical: the ternary is replaced at build time. In production import.meta.env.DEV is
// false, so the dynamic import and the page are dropped from the bundle (brief 7.2 item 3).
const ComponentsPage = import.meta.env.DEV ? lazy(() => import("./dev/ComponentsPage")) : null;

export const routes: RouteObject[] = [
  {
    element: <Shell />,
    errorElement: <RouteError />,
    children: [
      {
        // Pathless route: a page error renders here, inside the shell (CC-043).
        errorElement: <RouteError />,
        children: [
          { index: true, element: <RequireAccount><HomePage /></RequireAccount> },
          { path: "send", element: <RequireAccount><SendPage /></RequireAccount> },
          { path: "topup", element: <RequireAccount><TopUpPage /></RequireAccount> },
          { path: "activity", element: <RequireAccount><ActivityPage /></RequireAccount> },
          { path: "activity/:id", element: <RequireAccount><ReceiptPage /></RequireAccount> },
          { path: "notifications", element: <RequireAccount><NotificationsPage /></RequireAccount> },
          { path: "accounts/new", element: <OpenAccountPage /> },
          { path: "status", element: <StatusPage /> },
          // No RequireAccount: anyone can watch and use the lane (SCREENS 4.10 Access).
          { path: "demo", element: <DemoPage /> },
          { path: "*", element: <NotFoundPage /> },
        ],
      },
    ],
  },
  ...(ComponentsPage
    ? [
        {
          path: "/dev/components",
          element: (
            <Suspense fallback={null}>
              <ComponentsPage />
            </Suspense>
          ),
        },
      ]
    : []),
];
