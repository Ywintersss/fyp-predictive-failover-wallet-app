import { expect, test } from "vitest";
import * as demo from "./index";
import type { MilestoneKind } from "./index";

test("index exports exactly the runtime values of B3's interface", () => {
  expect(Object.keys(demo).sort()).toEqual(
    [
      "EndReasonChip",
      "LiveChart",
      "MILESTONE_SHORT_LABEL",
      "PhaseChip",
      "RecentRequestsTable",
      "RequestOutcomeChip",
      "RunOutcomeChip",
      "ghostId",
      "placeLiveSeconds",
      "tInjOffsetS",
    ].sort(),
  );
});

test("MILESTONE_SHORT_LABEL covers all 11 kinds with a short word", () => {
  const kinds: MilestoneKind[] = [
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
  ];
  expect(Object.keys(demo.MILESTONE_SHORT_LABEL).sort()).toEqual([...kinds].sort());
  expect(demo.MILESTONE_SHORT_LABEL.promotion).toBe("Promoted");
  expect(demo.MILESTONE_SHORT_LABEL.act).toBe("Acted");
  expect(demo.MILESTONE_SHORT_LABEL.primary_frozen).toBe("Frozen");
  for (const label of Object.values(demo.MILESTONE_SHORT_LABEL)) expect(label.length).toBeLessThanOrEqual(10);
});
