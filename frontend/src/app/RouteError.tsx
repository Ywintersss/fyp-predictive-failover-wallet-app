import { useEffect } from "react";
import { useRouteError } from "react-router";
import { ErrorBoundaryPage } from "../components/failover/ErrorBoundaryPage";
import { flags } from "../config";

/** SCREENS.md 4.9.2: wraps each route. Debug mode adds the error message and stack. */
export const RouteError = () => {
  const error = useRouteError();
  useEffect(() => {
    console.error("A route stopped working", error);
  }, [error]);
  return <ErrorBoundaryPage error={error} showDetail={flags.debug} />;
};
