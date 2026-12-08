import { expect, test, vi } from "vitest";
import { ghostId, placeLiveMilestones, placeLiveSeconds, tInjOffsetS } from "./placement";
import type { LiveSecond, Milestone, MilestoneKind } from "./types";

const LOAD = "2026-12-08T10:00:00.000Z";
// Injection 70.5 s after load start, so the offset is -70.5 s.
const INJ = "2026-12-08T10:01:10.500Z";

const ms = (kind: MilestoneKind, at: string): Milestone => ({ kind, at, t_inj_s: null });
const sec = (t_s: number, ok = 10, failed = 0): LiveSecond => ({
  t_s,
  transfers_ok: ok,
  transfers_failed: failed,
  reads_ok: 99,
  reads_failed: 98,
});
const injected = [ms("load_started", LOAD), ms("fault_injected", INJ)];

test("tInjOffsetS is null while either milestone is missing", () => {
  expect(tInjOffsetS([])).toBeNull();
  expect(tInjOffsetS([ms("load_started", LOAD)])).toBeNull();
  expect(tInjOffsetS([ms("fault_injected", INJ)])).toBeNull();
});

test("tInjOffsetS is load_started.at minus fault_injected.at in seconds", () => {
  expect(tInjOffsetS(injected)).toBe(-70.5);
});

test("tInjOffsetS treats an unparseable time as missing and reports it", () => {
  const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
  expect(tInjOffsetS([ms("load_started", "not a time"), ms("fault_injected", INJ)])).toBeNull();
  expect(error).toHaveBeenCalledWith(expect.stringContaining("load_started"));
});

test("before the injection the newest second sits at 0", () => {
  const placed = placeLiveSeconds([sec(7), sec(5), sec(6)], [ms("load_started", LOAD)]);
  expect(placed.map((p) => p.t_inj_s)).toEqual([-2, -1, 0]);
});

test("after the injection t_inj = t_s + offset, rounded to the whole second", () => {
  const placed = placeLiveSeconds([sec(70), sec(75), sec(140)], injected);
  // 70 - 70.5 = -0.5 rounds to 0 (never -0); 4.5 rounds to 5; 69.5 rounds to 70.
  expect(placed.map((p) => p.t_inj_s)).toEqual([0, 5, 70]);
  expect(Object.is(placed[0]?.t_inj_s, -0)).toBe(false);
});

test("the same seconds snap from 'now' to injection time when the injection arrives", () => {
  const seconds = [sec(80), sec(81)];
  expect(placeLiveSeconds(seconds, [ms("load_started", LOAD)]).map((p) => p.t_inj_s)).toEqual([-1, 0]);
  expect(placeLiveSeconds(seconds, injected).map((p) => p.t_inj_s)).toEqual([10, 11]);
});

test("ok and failed are transfers only; reads are not drawn", () => {
  expect(placeLiveSeconds([sec(80, 12, 3)], injected)).toEqual([{ t_inj_s: 10, ok: 12, failed: 3 }]);
});

test("D389: without window_closed, seconds starting at or after injection + 83.041 s are dropped", () => {
  // 153 - 70.5 = 82.5 is kept; 154 - 70.5 = 83.5 is dropped.
  const placed = placeLiveSeconds([sec(153), sec(154), sec(160, 0, 40)], injected);
  expect(placed.map((p) => p.t_inj_s)).toEqual([83]);
});

test("D389: the window_closed milestone sets the clip when held", () => {
  const withClose = [...injected, ms("window_closed", "2026-12-08T10:02:30.700Z")]; // inj + 80.2 s
  const placed = placeLiveSeconds([sec(150), sec(151)], withClose);
  // 150 - 70.5 = 79.5 is kept; 151 - 70.5 = 80.5 is at or after 80.2 and dropped.
  expect(placed.map((p) => p.t_inj_s)).toEqual([80]);
});

test("D389: no clip before the injection is known", () => {
  const placed = placeLiveSeconds([sec(400), sec(401)], [ms("load_started", LOAD)]);
  expect(placed).toHaveLength(2);
});

test("duplicates by t_s merge and the later one wins; output is sorted", () => {
  const placed = placeLiveSeconds([sec(82, 1), sec(80), sec(82, 7, 2), sec(81)], injected);
  expect(placed).toEqual([
    { t_inj_s: 10, ok: 10, failed: 0 },
    { t_inj_s: 11, ok: 10, failed: 0 },
    { t_inj_s: 12, ok: 7, failed: 2 },
  ]);
});

test("empty input gives empty output", () => {
  expect(placeLiveSeconds([], [])).toEqual([]);
  expect(placeLiveSeconds([], injected)).toEqual([]);
});

test("live milestones are placed by at - fault_injected.at, none before the injection is known", () => {
  expect(placeLiveMilestones([ms("load_started", LOAD), ms("act", INJ)])).toEqual([]);
  const placed = placeLiveMilestones([...injected, ms("promotion", "2026-12-08T10:01:27.250Z")]);
  expect(placed).toEqual([
    { kind: "load_started", t_inj_s: -70.5 },
    { kind: "fault_injected", t_inj_s: 0 },
    { kind: "promotion", t_inj_s: 16.75 },
  ]);
});

test("ghostId is <scenario>-<arm>", () => {
  expect(ghostId("slow-then-crash", "reactive")).toBe("slow-then-crash-reactive");
  expect(ghostId("slow-recovers", "proactive")).toBe("slow-recovers-proactive");
});
