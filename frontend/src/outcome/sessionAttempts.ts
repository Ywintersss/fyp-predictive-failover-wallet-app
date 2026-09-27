import { useSyncExternalStore } from "react";
import { readStorage, writeStorage } from "../lib/storage";
import type { MoneyKind } from "./messages";

/** SCREENS.md 2.4: failed and unknown attempts, per active account, for this browser session. */
export type SessionAttempt = {
  id: string;
  kind: MoneyKind;
  amount: string;
  counterpartyName: string | null;
  counterpartyId: string | null;
  reference: string | null;
  state: "failed" | "unknown" | "not_sent";
  message: string;
  at: string;
};

export const SESSION_ATTEMPTS_KEY = "vl-session-attempts";

type Stored = Record<string, SessionAttempt[]>;
const EMPTY: SessionAttempt[] = [];
const listeners = new Set<() => void>();
let cache: { raw: string | null; parsed: Stored } = { raw: null, parsed: {} };

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
const isNullableString = (value: unknown) => value === null || typeof value === "string";
const isAttempt = (value: unknown): value is SessionAttempt =>
  isRecord(value) &&
  typeof value.id === "string" &&
  (value.kind === "transfer" || value.kind === "topup") &&
  typeof value.amount === "string" &&
  isNullableString(value.counterpartyName) &&
  isNullableString(value.counterpartyId) &&
  isNullableString(value.reference) &&
  (value.state === "failed" || value.state === "unknown" || value.state === "not_sent") &&
  typeof value.message === "string" &&
  typeof value.at === "string";

/** Parses once per stored string, so repeated reads return the same arrays. */
const load = (): Stored => {
  const raw = readStorage("session", SESSION_ATTEMPTS_KEY);
  if (raw === cache.raw) return cache.parsed;
  const parsed: Stored = {};
  if (raw !== null) {
    try {
      const value: unknown = JSON.parse(raw);
      if (!isRecord(value)) throw new Error("not an object");
      for (const [accountId, list] of Object.entries(value)) {
        if (!Array.isArray(list)) {
          console.warn(`Session attempts: ignoring a malformed list for ${accountId}`);
          continue;
        }
        const valid = list.filter(isAttempt);
        if (valid.length !== list.length) console.warn(`Session attempts: ignoring ${list.length - valid.length} malformed entries`);
        parsed[accountId] = valid;
      }
    } catch (error) {
      console.warn("Session attempts: the stored value is unreadable, starting empty", error);
    }
  }
  cache = { raw, parsed };
  return parsed;
};

const save = (next: Stored): void => {
  writeStorage("session", SESSION_ATTEMPTS_KEY, JSON.stringify(next));
  listeners.forEach((listener) => listener());
};

export const readAttempts = (accountId: string): SessionAttempt[] => load()[accountId] ?? EMPTY;

/** Adds the attempt at the top, or replaces the one with the same ID where it is. */
export const upsertAttempt = (accountId: string, attempt: SessionAttempt): void => {
  const all = load();
  const list = all[accountId] ?? EMPTY;
  const next = list.some((item) => item.id === attempt.id) ? list.map((item) => (item.id === attempt.id ? attempt : item)) : [attempt, ...list];
  save({ ...all, [accountId]: next });
};

export const removeAttempt = (accountId: string, id: string): void => {
  const all = load();
  const list = all[accountId] ?? EMPTY;
  if (!list.some((item) => item.id === id)) return;
  save({ ...all, [accountId]: list.filter((item) => item.id !== id) });
};

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

export const useSessionAttempts = (accountId: string): SessionAttempt[] => useSyncExternalStore(subscribe, () => readAttempts(accountId));
