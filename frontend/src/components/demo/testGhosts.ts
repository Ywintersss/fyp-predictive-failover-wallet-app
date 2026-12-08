// Test-only helper: loads the committed recorded runs from public/ghosts/ and checks their shape
// at runtime against the generated GhostRun type. Imported only by tests.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { GhostRun } from "./types";

export const GHOST_IDS = [
  "slow-then-crash-reactive",
  "slow-then-crash-proactive",
  "slow-recovers-proactive",
  "slow-recovers-reactive",
] as const;

const KINDS = new Set([
  "load_started",
  "fault_ready",
  "fault_pressed",
  "fault_injected",
  "act",
  "primary_frozen",
  "promotion",
  "first_failed_write",
  "first_ack_after_promotion",
  "window_closed",
  "load_stopped",
]);
const STATS = new Set(["mean", "median", "single_run", "count", "rate"]);

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
const isInt = (value: unknown): value is number => typeof value === "number" && Number.isInteger(value);
const isFigure = (f: unknown): boolean =>
  isRecord(f) &&
  typeof f.label === "string" &&
  typeof f.value === "number" &&
  typeof f.unit === "string" &&
  isInt(f.n) &&
  typeof f.stat === "string" &&
  STATS.has(f.stat) &&
  typeof f.source === "string";

/** Throws with the failing field when the value is not a GhostRun. */
export const assertGhostRun = (value: unknown): GhostRun => {
  const fail = (field: string): never => {
    throw new Error(`not a GhostRun: ${field}`);
  };
  if (!isRecord(value)) return fail("root");
  if (typeof value.ghost_id !== "string") fail("ghost_id");
  if (typeof value.source_run_id !== "string") fail("source_run_id");
  if (value.scenario !== "slow-then-crash" && value.scenario !== "slow-recovers") fail("scenario");
  if (value.arm !== "reactive" && value.arm !== "proactive") fail("arm");
  if (value.theta !== null && typeof value.theta !== "number") fail("theta");
  if (value.params_id !== "eks-cal-1") fail("params_id");
  if (value.aligned_at !== "injection") fail("aligned_at");
  if (typeof value.source_sha256 !== "string") fail("source_sha256");
  if (!Array.isArray(value.seconds)) return fail("seconds");
  value.seconds.forEach((s, i) => {
    if (!isRecord(s) || !isInt(s.t_inj_s) || !isInt(s.transfers_ok) || !isInt(s.transfers_failed)) fail(`seconds[${i}]`);
  });
  if (!Array.isArray(value.milestones)) return fail("milestones");
  value.milestones.forEach((m, i) => {
    if (!isRecord(m) || typeof m.kind !== "string" || !KINDS.has(m.kind) || typeof m.t_inj_s !== "number") fail(`milestones[${i}]`);
  });
  if (!Array.isArray(value.run_figures) || !value.run_figures.every(isFigure)) fail("run_figures");
  if (!Array.isArray(value.pack_figures) || !value.pack_figures.every(isFigure)) fail("pack_figures");
  return value as GhostRun;
};

export const loadGhost = (id: (typeof GHOST_IDS)[number]): GhostRun => {
  // Vitest's root is frontend/. import.meta.url is not a file URL in a non-test module here.
  const path = join(process.cwd(), "public", "ghosts", `${id}.json`);
  return assertGhostRun(JSON.parse(readFileSync(path, "utf8")));
};
