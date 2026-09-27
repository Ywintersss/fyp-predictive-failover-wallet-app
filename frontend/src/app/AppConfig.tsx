import { createContext, useContext } from "react";

/** Poll intervals from SCREENS.md 1.5. Tests shorten them. */
export type Intervals = { runStatusMs: number; unreadMs: number; statusMs: number };

export const DEFAULT_INTERVALS: Intervals = { runStatusMs: 5000, unreadMs: 30_000, statusMs: 5000 };

export const IntervalsContext = createContext<Intervals>(DEFAULT_INTERVALS);

export const useIntervals = (): Intervals => useContext(IntervalsContext);
