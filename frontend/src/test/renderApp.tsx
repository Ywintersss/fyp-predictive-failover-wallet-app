import { render } from "@testing-library/react";
import type { HttpHandler } from "msw";
import { createMemoryRouter } from "react-router";
import { RouterProvider } from "react-router/dom";
import { ACTIVE_ACCOUNT_KEY } from "../app/activeAccount";
import type { Intervals } from "../app/AppConfig";
import { AppProviders } from "../app/AppProviders";
import { createMockDb, type MockDb } from "../mocks/db";
import { FIXTURE_IDS } from "../mocks/fixtures";
import { createHandlers } from "../mocks/handlers";
import type { Scenario } from "../mocks/scenarios";
import { routes } from "../routes";
import { requestLog, server, testApiClient } from "./server";

export type RenderAppOptions = {
  path?: string;
  state?: unknown;
  scenario?: Scenario;
  /** Defaults to Aisyah; null starts with no active account. */
  activeAccountId?: string | null;
  db?: MockDb;
  intervals?: Partial<Intervals>;
  timeoutMs?: number;
  /** Delay of the slow scenario (default 20ms). */
  slowMs?: number;
  /** Handlers that take precedence over the mock API, for one-off failures. */
  overrides?: HttpHandler[];
};

// Long intervals by default so polls do not add noise; tests that need polling shorten them.
const TEST_INTERVALS: Intervals = { runStatusMs: 60_000, unreadMs: 60_000, statusMs: 60_000 };

/** Renders the real routes against the mock API, with fresh state for every call. */
export const renderApp = ({
  path = "/",
  state,
  scenario: initialScenario = "normal",
  activeAccountId = FIXTURE_IDS.aisyah,
  db = createMockDb(),
  intervals,
  timeoutMs = 200,
  slowMs = 20,
  overrides = [],
}: RenderAppOptions = {}) => {
  let scenario = initialScenario;
  // Handlers passed first take precedence, so overrides win over the mock API.
  server.use(...overrides, ...createHandlers(db, { scenario: () => scenario, slowMs }));
  if (activeAccountId !== null) window.localStorage.setItem(ACTIVE_ACCOUNT_KEY, activeAccountId);
  const router = createMemoryRouter(routes, { initialEntries: [state === undefined ? path : { pathname: path, state }] });
  const view = render(
    <AppProviders client={testApiClient(timeoutMs)} intervals={{ ...TEST_INTERVALS, ...intervals }}>
      <RouterProvider router={router} />
    </AppProviders>,
  );
  return {
    ...view,
    db,
    router,
    requests: requestLog,
    setScenario: (next: Scenario) => {
      scenario = next;
    },
  };
};
