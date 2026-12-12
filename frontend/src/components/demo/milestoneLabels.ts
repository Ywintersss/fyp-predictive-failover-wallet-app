import type { MilestoneKind } from "./types";

/**
 * Short marker labels above the chart (DESIGN 10.8.1 item 5). The long labels of SCREENS 4.10
 * item 3 belong to the milestone list on the page (B2).
 */
export const MILESTONE_SHORT_LABEL: Record<MilestoneKind, string> = {
  load_started: "Load on",
  fault_ready: "Ready",
  fault_pressed: "Pressed",
  fault_injected: "Fault",
  act: "Acted",
  primary_frozen: "Frozen",
  promotion: "Promoted",
  first_failed_write: "First fail",
  first_ack_after_promotion: "First ack",
  window_closed: "Window end",
  load_stopped: "Load off",
  recommended: "Recommended", // SCREENS 4.10.x item 6
};
