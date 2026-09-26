import { lazy, Suspense } from "react";
import type { RouteObject } from "react-router";
import { FoundationPage } from "./FoundationPage";

// Critical: the ternary is replaced at build time. In production import.meta.env.DEV is
// false, so the dynamic import and the page are dropped from the bundle (brief 7.2 item 3).
const ComponentsPage = import.meta.env.DEV ? lazy(() => import("./dev/ComponentsPage")) : null;

export const routes: RouteObject[] = [
  { path: "/", element: <FoundationPage /> },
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
