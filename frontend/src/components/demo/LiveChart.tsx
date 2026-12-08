import { useEffect, useId, useMemo, useRef, useState, type RefObject } from "react";
import { DataTable, type Column } from "../data/DataTable";
import { lastTenSummary, xTicks, yMax, type LastTen } from "./chartMath";
import { phaseWord } from "./chips";
import { GhostOverlay, HatchPattern } from "./GhostOverlay";
import { formatT, layoutMarkers, MilestoneMarkers, numberMarkers, type LaidOutMarker, type Marker } from "./MilestoneMarkers";
import { MILESTONE_SHORT_LABEL } from "./milestoneLabels";
import { placeLiveMilestones, placeLiveSeconds, tInjOffsetS, WINDOW_S, type PlacedSecond } from "./placement";
import { linePath, makeScale, onAxis, type Scale } from "./scale";
import type { DemoPhase, GhostRun, LiveSecond, Milestone } from "./types";

export interface LiveChartProps {
  seconds: LiveSecond[]; // every second the page holds for the current run, any order; [] if none
  milestones: Milestone[]; // X1's milestones for the current run; [] if none
  phase: DemoPhase | null; // X1's phase; null before X1 has answered
  ghost: GhostRun | null; // the recorded run to compare with; null while it loads
}

/** Phases in which the "Now" line is drawn (DESIGN 10.8.1 item 4). */
const NOW_PHASES: ReadonlySet<DemoPhase> = new Set(["warming_up", "fault_armed", "observing", "reporting"]);
/** Phases in which a run is in progress, so "Start a run" would be wrong. */
const RUN_PHASES: ReadonlySet<DemoPhase> = new Set(["preparing", "warming_up", "fault_armed", "observing", "reporting", "resetting"]);
const NARROW_QUERY = "(max-width: 639.98px)";
const DEFAULT_WIDTH = 720;

/** "Under 640px" from the viewport (DESIGN 10.8 and 10.8.1). */
const useNarrow = (): boolean => {
  const [narrow, setNarrow] = useState(() => window.matchMedia(NARROW_QUERY).matches);
  useEffect(() => {
    const media = window.matchMedia(NARROW_QUERY);
    const update = () => setNarrow(media.matches);
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);
  return narrow;
};

/** The card's width, so the SVG follows it. Falls back to a fixed width where ResizeObserver is missing. */
const useWidth = (ref: RefObject<HTMLDivElement | null>): number => {
  const [width, setWidth] = useState(DEFAULT_WIDTH);
  useEffect(() => {
    const element = ref.current;
    if (element === null || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver((entries) => {
      const measured = entries[0]?.contentRect.width ?? 0;
      if (measured > 0) setWidth(Math.round(measured));
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [ref]);
  return width;
};

const recordedName = (ghost: GhostRun | null): string => (ghost === null ? "Recorded run (loading)" : `Recorded run ${ghost.source_run_id}`);

const LegendSwatch = ({ kind, hatchId }: { kind: "live-ok" | "live-failed" | "recorded-ok" | "recorded-failed"; hatchId: string }) => (
  <svg aria-hidden width={24} height={12} className="shrink-0">
    {kind === "live-ok" && <line x1={0} y1={6} x2={24} y2={6} className="stroke-accent" strokeWidth={2} />}
    {kind === "live-failed" && <rect x={6} y={1} width={12} height={10} className="fill-danger-fill" />}
    {kind === "recorded-ok" && <line x1={0} y1={6} x2={24} y2={6} className="stroke-fg-muted" strokeWidth={2} strokeDasharray="6 4" />}
    {kind === "recorded-failed" && (
      <rect x={6.5} y={1.5} width={11} height={9} fill={`url(#${hatchId})`} className="stroke-fg-muted" strokeWidth={1} />
    )}
  </svg>
);

/** HTML legend above the SVG, one entry per series (DESIGN 10.8.1 item 6, DESIGN 13 item 11). */
const Legend = ({ ghost, hatchId }: { ghost: GhostRun | null; hatchId: string }) => {
  const recorded = recordedName(ghost);
  const entries = [
    { kind: "live-ok", text: "This run (live estimate), ok" },
    { kind: "live-failed", text: "This run (live estimate), failed" },
    { kind: "recorded-ok", text: `${recorded}, ok` },
    { kind: "recorded-failed", text: `${recorded}, failed` },
  ] as const;
  return (
    <ul className="flex flex-wrap gap-x-md gap-y-xs text-body-sm text-fg-muted">
      {entries.map((entry) => (
        <li key={entry.kind} className="flex items-center gap-xs">
          <LegendSwatch kind={entry.kind} hatchId={hatchId} />
          {entry.text}
        </li>
      ))}
    </ul>
  );
};

/** This run's series: failed as solid bars with a 1px gap, ok as a solid 2px line. */
const LiveSeries = ({ placed, scale }: { placed: PlacedSecond[]; scale: Scale }) => {
  const barWidth = Math.max(scale.step - 1, 0.5);
  return (
    <g data-series="live">
      {placed
        .filter((s) => s.failed > 0 && onAxis(s.t_inj_s))
        .map((s) => (
          <rect
            key={s.t_inj_s}
            data-series="live-failed"
            data-t={s.t_inj_s}
            x={scale.x(s.t_inj_s) + 0.5}
            y={scale.y(s.failed)}
            width={barWidth}
            height={scale.bottom - scale.y(s.failed)}
            className="fill-danger-fill"
          />
        ))}
      <path
        d={linePath(
          placed.map((s) => ({ t: s.t_inj_s, value: s.ok })),
          scale,
        )}
        data-series="live-ok"
        fill="none"
        className="stroke-accent"
        strokeWidth={2}
      />
    </g>
  );
};

/** Grid, axis lines, ticks and axis titles (DESIGN 10.8.1 item 1). */
const Axes = ({ scale, narrow }: { scale: Scale; narrow: boolean }) => {
  const yTicks: number[] = [];
  for (let v = 0; v <= scale.yTop; v += 10) yTicks.push(v);
  return (
    <g data-part="axes">
      {yTicks.map((v) => (
        <g key={`y${v}`}>
          <line x1={scale.left} x2={scale.right} y1={scale.y(v)} y2={scale.y(v)} className="stroke-border" strokeWidth={1} />
          <text x={scale.left - 6} y={scale.y(v) + 4} textAnchor="end" className="fill-fg-muted text-label-sm tabular-nums">
            {v}
          </text>
        </g>
      ))}
      <line x1={scale.left} x2={scale.right} y1={scale.bottom} y2={scale.bottom} className="stroke-border-input" strokeWidth={1} />
      <line x1={scale.left} x2={scale.left} y1={scale.top} y2={scale.bottom} className="stroke-border-input" strokeWidth={1} />
      {xTicks(narrow).map((t) => (
        <g key={`x${t}`}>
          <line x1={scale.x(t)} x2={scale.x(t)} y1={scale.bottom} y2={scale.bottom + 4} className="stroke-border-input" strokeWidth={1} />
          <text x={scale.x(t)} y={scale.bottom + 16} textAnchor="middle" className="fill-fg-muted text-label-sm tabular-nums">
            {t > 0 ? `+${t}` : t}
          </text>
        </g>
      ))}
      <text x={(scale.left + scale.right) / 2} y={scale.height - 4} textAnchor="middle" className="fill-fg-muted text-label-sm">
        Seconds from fault (0 = fault reached the primary)
      </text>
    </g>
  );
};

/** The measured window band from 0 to +83.041 s (DESIGN 10.8.1 item 3). */
const WindowBand = ({ scale }: { scale: Scale }) => (
  <g data-part="window">
    <rect x={scale.x(0)} y={scale.top} width={scale.x(WINDOW_S) - scale.x(0)} height={scale.bottom - scale.top} className="fill-muted" />
    <text x={scale.x(0) + 4} y={scale.top + 12} className="fill-fg-muted text-label-sm">
      Measured window, 83 s
    </text>
  </g>
);

/** The "Now" line at the right edge of the newest placed live second (DESIGN 10.8.1 item 4). */
const NowLine = ({ t, scale }: { t: number; scale: Scale }) => (
  <g data-part="now">
    <line x1={scale.x(t)} x2={scale.x(t)} y1={scale.top} y2={scale.bottom} className="stroke-fg" strokeWidth={1} />
    <text x={scale.x(t) + 4} y={scale.top + 12} className="fill-fg text-label-sm">
      Now
    </text>
  </g>
);

const lastTenSentence = (summary: LastTen): string => {
  const live = `Last 10 s: this run ${summary.live.ok} ok, ${summary.live.failed} failed.`;
  const recorded =
    summary.recorded === null
      ? "Recorded run at the same point: still loading."
      : `Recorded run at the same point: ${summary.recorded.ok} ok, ${summary.recorded.failed} failed.`;
  return `${live} ${recorded}`;
};

type NumbersRow = { t: number; live: PlacedSecond | undefined; recorded: GhostRun["seconds"][number] | undefined };

/** Caption and first column switch at the injection, as RecentRequestsTable's time column does. */
const numbersCaption = (faultAligned: boolean): string =>
  faultAligned ? "Transfers per second, by second from the fault" : "Transfers per second (0 is now)";

const numberColumns = (faultAligned: boolean): Column<NumbersRow>[] => [
  {
    key: "t",
    header: faultAligned ? "Seconds from fault" : "Seconds (0 is now)",
    cell: (r) => (r.t > 0 ? `+${r.t}` : `${r.t}`),
    align: "right",
  },
  { key: "live-ok", header: "This run ok (live estimate)", cell: (r) => r.live?.ok ?? "n/a", align: "right" },
  { key: "live-failed", header: "This run failed (live estimate)", cell: (r) => r.live?.failed ?? "n/a", align: "right" },
  { key: "rec-ok", header: "Recorded run ok", cell: (r) => r.recorded?.transfers_ok ?? "n/a", align: "right" },
  { key: "rec-failed", header: "Recorded run failed", cell: (r) => r.recorded?.transfers_failed ?? "n/a", align: "right" },
];

/** "Recorded run markers: R1 Acted +14.3 s, R2 ..." for recorded markers drawn as dots; null if none. */
const recordedDotsNote = (laidOut: LaidOutMarker[]): string | null => {
  const items = laidOut
    .filter((m) => m.run === "recorded" && m.dot !== null)
    .map((m) => `${m.dot} ${MILESTONE_SHORT_LABEL[m.kind]} ${formatT(m.t_inj_s)}`);
  return items.length === 0 ? null : `Recorded run markers: ${items.join(", ")}.`;
};

/** One row per second held by either run, in time order. */
const numbersRows = (placed: PlacedSecond[], ghost: GhostRun | null): NumbersRow[] => {
  const live = new Map(placed.map((s) => [s.t_inj_s, s]));
  const recorded = new Map((ghost?.seconds ?? []).map((s) => [s.t_inj_s, s]));
  const times = [...new Set([...live.keys(), ...recorded.keys()])].sort((a, b) => a - b);
  return times.map((t) => ({ t, live: live.get(t), recorded: recorded.get(t) }));
};

/**
 * The live chart of SCREENS 4.10 item 4, drawn as DESIGN 10.8.1 says: legend, SVG, the notes,
 * the "Last 10 s" sentence and the "Show the numbers" table. The card, its title and the
 * "Compare with" select belong to the page (B2).
 */
export const LiveChart = ({ seconds, milestones, phase, ghost }: LiveChartProps) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const width = useWidth(containerRef);
  const narrow = useNarrow();
  const hatchId = `vl-hatch-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;

  const offset = tInjOffsetS(milestones);
  const placed = useMemo(() => placeLiveSeconds(seconds, milestones), [seconds, milestones]);
  const injectionKnown = offset !== null;
  // "No run held": nothing live in the page and no run in progress (SCREENS 4.10 item 4).
  const runHeld = seconds.length > 0 || milestones.length > 0 || (phase !== null && RUN_PHASES.has(phase));

  const markers: Marker[] = [
    ...(ghost === null ? [] : numberMarkers(ghost.milestones, "recorded")),
    ...numberMarkers(placeLiveMilestones(milestones), "live"),
  ];

  const values = [...placed.flatMap((s) => [s.ok, s.failed]), ...(ghost?.seconds ?? []).flatMap((s) => [s.transfers_ok, s.transfers_failed])];
  const scale = makeScale(width, narrow ? 200 : 240, yMax(values));
  const laidOut = layoutMarkers(markers, scale);
  const dotsNote = recordedDotsNote(laidOut);

  const newest = placed[placed.length - 1];
  const nowT = phase !== null && NOW_PHASES.has(phase) && newest !== undefined ? newest.t_inj_s + 1 : null;
  // Aligned at the fault once the injection is known, and when no run is held (only the
  // recorded run is drawn). Otherwise 0 is now. The band and the numbers table follow this.
  const faultAligned = injectionKnown || !runHeld;

  const summary = lastTenSummary(placed, ghost?.seconds ?? null);
  const phaseText = phase === null ? "phase not known yet" : `phase ${phaseWord(phase)}`;
  const liveText = placed.length > 0 ? "this run (live estimate)" : "no live traffic yet";
  // Keep the run ID's case: it is an identifier, not prose.
  const recordedText = ghost === null ? "recorded run (loading)" : `recorded run ${ghost.source_run_id}`;
  const ariaLabel = `Transfers per second, ${liveText}, and ${recordedText}, aligned at the fault. Current ${phaseText}.`;

  return (
    <div className="flex flex-col gap-sm">
      <Legend ghost={ghost} hatchId={hatchId} />
      <div ref={containerRef} className="w-full">
        <svg role="img" aria-label={ariaLabel} width={scale.width} height={scale.height} className="block max-w-full">
          <defs>
            <HatchPattern id={hatchId} />
          </defs>
          {faultAligned && <WindowBand scale={scale} />}
          <Axes scale={scale} narrow={narrow} />
          {ghost !== null && <GhostOverlay ghost={ghost} scale={scale} hatchId={hatchId} />}
          <LiveSeries placed={placed} scale={scale} />
          <MilestoneMarkers markers={laidOut} scale={scale} />
          {nowT !== null && onAxis(nowT - 1) && <NowLine t={nowT} scale={scale} />}
        </svg>
      </div>
      {!runHeld && <p className="text-body-sm text-fg-muted">Start a run to see live traffic.</p>}
      {runHeld && !injectionKnown && <p className="text-body-sm text-fg-muted">0 is now until the fault reaches the primary.</p>}
      {dotsNote !== null && <p className="text-body-sm text-fg-muted">{dotsNote}</p>}
      {summary !== null && <p className="text-body-md text-fg">{lastTenSentence(summary)}</p>}
      <details className="text-body-sm">
        <summary className="cursor-pointer text-fg">Show the numbers</summary>
        <div className="mt-sm">
          <DataTable
            caption={numbersCaption(faultAligned)}
            columns={numberColumns(faultAligned)}
            rows={numbersRows(placed, ghost)}
            rowKey={(r) => `${r.t}`}
            state="ready"
            emptyMessage="No traffic yet."
          />
        </div>
      </details>
    </div>
  );
};
