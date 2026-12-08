import { useQuery } from "@tanstack/react-query";
import { createContext, useContext, useMemo, type ReactNode } from "react";
import { useApi } from "./ApiContext";
import { useIntervals } from "./AppConfig";
import { queryKeys, readLoadgen } from "./queries";

export type RunStatus = {
  /** False until L1 has answered once, successfully or not. */
  known: boolean;
  /** An evaluation run is in progress: state running and mode not exactly "demo". Freezes the wallet. */
  running: boolean;
  /** A demo run is in progress: state running and mode exactly "demo". Never freezes (SCREENS.md 1.6, D368). */
  demoRunning: boolean;
  /** null before the first answer; false when L1 failed (shown as Unreachable on /status). */
  reachable: boolean | null;
  runId: string | null;
  endsAt: string | null;
  checkedAt: string | null;
};

export const RUN_LOCK_REASON = "Paused while an experiment run is in progress.";

const UNKNOWN: RunStatus = { known: false, running: false, demoRunning: false, reachable: null, runId: null, endsAt: null, checkedAt: null };
// Outside AppProviders (isolated component tests) nothing polls L1, so nothing is frozen.
// Inside the app, RunStatusProvider always supplies the real value.
const NO_PROVIDER: RunStatus = { ...UNKNOWN, known: true };
const RunStatusContext = createContext<RunStatus>(NO_PROVIDER);

/**
 * Polls L1 every 5s, never paused (SCREENS.md 1.5). Critical: this is the only query that
 * bypasses useWalletQuery, because it is the one request allowed during a run (SCREENS.md 1.6).
 */
export const RunStatusProvider = ({ children }: { children: ReactNode }) => {
  const api = useApi();
  const { runStatusMs } = useIntervals();
  const query = useQuery({
    queryKey: queryKeys.loadgen(),
    queryFn: () => readLoadgen(api),
    refetchInterval: runStatusMs,
    refetchIntervalInBackground: true,
    meta: { tracksConnection: false },
  });

  const value = useMemo((): RunStatus => {
    if (query.status === "pending") return UNKNOWN;
    // A generator that cannot answer is not driving a run (SCREENS.md 1.6).
    if (query.status === "error") return { known: true, running: false, demoRunning: false, reachable: false, runId: null, endsAt: null, checkedAt: null };
    const status = query.data;
    // Critical: only mode exactly "demo" unfreezes. "evaluation", null, missing (an older Load
    // Generator) or any other value freezes the wallet (SCREENS.md 1.6, D368).
    const active = status.state === "running";
    const demo = active && status.mode === "demo";
    return { known: true, running: active && !demo, demoRunning: demo, reachable: true, runId: status.run_id, endsAt: status.ends_at, checkedAt: status.checked_at };
  }, [query.status, query.data]);

  return <RunStatusContext.Provider value={value}>{children}</RunStatusContext.Provider>;
};

export const useRunStatus = (): RunStatus => useContext(RunStatusContext);

/** True while no request but L1 may be made. */
export const useFrozen = (): boolean => {
  const { known, running } = useRunStatus();
  return !known || running;
};

/** The disabledReason for any control that would send a request (DESIGN.md 10.1). */
export const useFreezeReason = (): string | null => {
  const { known, running } = useRunStatus();
  if (running) return RUN_LOCK_REASON;
  return known ? null : "Checking for an experiment run.";
};
