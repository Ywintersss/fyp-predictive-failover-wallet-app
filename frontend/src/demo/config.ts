import { createContext, useContext } from "react";

/** SCREENS 1.5: X1 and X2 every 1 s. Tests shorten them through the context. */
export type DemoIntervals = { statusMs: number; liveMs: number };

export const DEFAULT_DEMO_INTERVALS: DemoIntervals = { statusMs: 1000, liveMs: 1000 };

export const DemoIntervalsContext = createContext<DemoIntervals>(DEFAULT_DEMO_INTERVALS);

export const useDemoIntervals = (): DemoIntervals => useContext(DemoIntervalsContext);
