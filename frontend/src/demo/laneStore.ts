import { useSyncExternalStore } from "react";
import type { RequestDebug } from "../lib/api";
import { readStorage, writeStorage } from "../lib/storage";

/**
 * The lane's attempts, this browser only (SCREENS 4.10 item 5). Critical: a separate key from
 * outcome/sessionAttempts.ts, so lane attempts never reach /activity (D376 point 5).
 */
export const LANE_STORAGE = "vl-demo-lane";
export const LANE_ACCOUNT_STORAGE = "vl-demo-lane-account";
export const LANE_LIMIT = 50;

export type LaneState = "sent" | "failed" | "unknown" | "not_sent";

export type LaneAttempt = {
  id: string;
  at: string;
  fromId: string;
  toId: string;
  toLabel: string;
  amount: string;
  state: LaneState;
  message: string | null;
  elapsedMs: number;
  debug: RequestDebug | null;
};

const STATES: ReadonlySet<string> = new Set<LaneState>(["sent", "failed", "unknown", "not_sent"]);
const EMPTY: LaneAttempt[] = [];
const listeners = new Set<() => void>();
let cache: { raw: string | null; rows: LaneAttempt[] } = { raw: null, rows: EMPTY };

const isAttempt = (value: unknown): value is LaneAttempt => {
  if (typeof value !== "object" || value === null) return false;
  const row = value as Record<string, unknown>;
  return (
    typeof row.id === "string" &&
    typeof row.at === "string" &&
    typeof row.toId === "string" &&
    typeof row.amount === "string" &&
    typeof row.state === "string" &&
    STATES.has(row.state)
  );
};

/** Newest first. A stored value that does not parse reads as empty, with a warning. */
export const readLaneAttempts = (): LaneAttempt[] => {
  const raw = readStorage("session", LANE_STORAGE);
  if (raw === cache.raw) return cache.rows;
  let rows: LaneAttempt[] = EMPTY;
  if (raw !== null) {
    try {
      const parsed: unknown = JSON.parse(raw);
      rows = Array.isArray(parsed) ? parsed.filter(isAttempt) : EMPTY;
    } catch (error) {
      console.warn("Demo lane: stored attempts are not readable; starting empty", error);
    }
  }
  cache = { raw, rows };
  return rows;
};

const write = (rows: LaneAttempt[]): void => {
  writeStorage("session", LANE_STORAGE, JSON.stringify(rows.slice(0, LANE_LIMIT)));
  listeners.forEach((listener) => listener());
};

/** Adds a new attempt at the top, or updates one in place; keeps at most 50. */
export const upsertLaneAttempt = (attempt: LaneAttempt): void => {
  const rows = readLaneAttempts();
  const index = rows.findIndex((row) => row.id === attempt.id);
  write(index < 0 ? [attempt, ...rows] : rows.map((row) => (row.id === attempt.id ? attempt : row)));
};

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

export const useLaneAttempts = (): LaneAttempt[] => useSyncExternalStore(subscribe, readLaneAttempts);
