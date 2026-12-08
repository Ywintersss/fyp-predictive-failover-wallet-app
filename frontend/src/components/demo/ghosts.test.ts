import { expect, test } from "vitest";
import { ghostId } from "./placement";
import { assertGhostRun, GHOST_IDS, loadGhost } from "./testGhosts";

test.each(GHOST_IDS)("%s loads and parses as a GhostRun", (id) => {
  const ghost = loadGhost(id);
  expect(ghost.ghost_id).toBe(id);
  expect(ghostId(ghost.scenario, ghost.arm)).toBe(id);
  // 151 buckets, -60 to +90 (plan 12 item 1), injection at 0.
  expect(ghost.seconds.map((s) => s.t_inj_s)).toEqual(Array.from({ length: 151 }, (_, i) => i - 60));
  expect(ghost.milestones.find((m) => m.kind === "fault_injected")?.t_inj_s).toBe(0);
});

test("the four files come from the runs named in the brief", () => {
  expect(GHOST_IDS.map((id) => loadGhost(id).source_run_id.slice(-4))).toEqual(["038d", "a87c", "90b8", "ee8a"]);
});

test("038d: recorded failed bars and first_failed_write at +48.684", () => {
  const ghost = loadGhost("slow-then-crash-reactive");
  const marker = ghost.milestones.find((m) => m.kind === "first_failed_write");
  expect(marker?.t_inj_s).toBeCloseTo(48.684, 3);
  const failed = ghost.seconds.filter((s) => s.transfers_failed > 0);
  expect(failed.length).toBeGreaterThan(0);
  // Red bars can start up to about 2 s before the marker (plan 11.5 item 2): the first one is
  // bucket 47 (47 to 48 s), 1.7 s before it.
  const first = failed[0]?.t_inj_s ?? Number.NaN;
  expect(first).toBe(47);
  expect((marker?.t_inj_s ?? 0) - first).toBeLessThan(2.5);
});

test("ee8a has neither MTTR milestone (D389)", () => {
  const kinds = loadGhost("slow-recovers-reactive").milestones.map((m) => m.kind);
  expect(kinds).not.toContain("first_failed_write");
  expect(kinds).not.toContain("first_ack_after_promotion");
});

test("assertGhostRun rejects a malformed file", () => {
  expect(() => assertGhostRun({ ghost_id: "x" })).toThrow(/not a GhostRun/);
  const bad = { ...loadGhost("slow-recovers-reactive"), seconds: [{ t_inj_s: "0" }] };
  expect(() => assertGhostRun(bad)).toThrow(/seconds\[0\]/);
});
