import { useSyncExternalStore } from "react";
import { readStorage, writeStorage } from "../lib/storage";

/** SCREENS 4.10 item 2: the accepted key lives in sessionStorage under this name. */
export const DEMO_KEY_STORAGE = "vl-demo-key";

const listeners = new Set<() => void>();
const notify = () => listeners.forEach((listener) => listener());

/** The stored key, or null. Only a key that X3 accepted is ever stored. */
export const readDemoKey = (): string | null => {
  const value = readStorage("session", DEMO_KEY_STORAGE);
  return value === null || value === "" ? null : value;
};

export const saveDemoKey = (key: string): void => {
  writeStorage("session", DEMO_KEY_STORAGE, key);
  notify();
};

/** "Forget key", and a 401 from X4 to X6 (SCREENS 4.10 item 2). */
export const forgetDemoKey = (): void => {
  writeStorage("session", DEMO_KEY_STORAGE, null);
  notify();
};

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

/** The accepted key, kept in step across every component that reads it. */
export const useDemoKey = (): string | null => useSyncExternalStore(subscribe, readDemoKey);
