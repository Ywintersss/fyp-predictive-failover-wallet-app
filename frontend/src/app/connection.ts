import { createContext, useContext, useSyncExternalStore } from "react";
import type { ReadHooks } from "../lib/queryClient";
import { isConnectionFailure } from "../lib/reads";

export type ConnectionStore = { subscribe: (listener: () => void) => () => void; isLost: () => boolean; hooks: ReadHooks };

/**
 * Connection-lost state (SCREENS.md 3): set by a read that fails with a timeout, network error
 * or 503, cleared by the next successful read. Writes use the outcome model instead.
 */
export const createConnectionStore = (): ConnectionStore => {
  let lost = false;
  const listeners = new Set<() => void>();
  const set = (next: boolean) => {
    if (next === lost) return;
    lost = next;
    listeners.forEach((listener) => listener());
  };
  // L1 opts out: a failing L1 means "no run", not "wallet unreachable" (CC-043).
  const tracks = (meta: Record<string, unknown> | undefined) => meta?.tracksConnection !== false;
  return {
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    isLost: () => lost,
    hooks: {
      onReadError: (error, meta) => {
        if (tracks(meta) && isConnectionFailure(error)) set(true);
      },
      onReadSuccess: (meta) => {
        if (tracks(meta)) set(false);
      },
    },
  };
};

export const ConnectionContext = createContext<ConnectionStore | null>(null);

export const useConnectionLost = (): boolean => {
  const store = useContext(ConnectionContext);
  if (!store) throw new Error("useConnectionLost needs AppProviders");
  return useSyncExternalStore(store.subscribe, store.isLost);
};
