import { render, screen } from "@testing-library/react";
import { expect, test } from "vitest";
import { EndReasonChip, PhaseChip, RecommendationChip, RequestOutcomeChip, RunOutcomeChip } from "./chips";

// DESIGN 10.8: word and colour classes per value. Every chip is an icon plus a word (DESIGN 7.4).
const phases = [
  ["idle", "No run", "bg-muted text-fg"],
  ["preparing", "Preparing", "bg-info-bg text-info-fg"],
  ["warming_up", "Warming up", "bg-info-bg text-info-fg"],
  ["fault_armed", "Ready for fault", "bg-accent-subtle text-accent-text"],
  ["observing", "Fault on", "bg-warning-bg text-warning-fg"],
  ["reporting", "Reporting", "bg-info-bg text-info-fg"],
  ["resetting", "Resetting", "bg-info-bg text-info-fg"],
  ["blocked", "Blocked", "bg-danger-bg text-danger-fg"],
] as const;

const outcomes = [
  ["failover", "Failover", "bg-info-bg text-info-fg"],
  ["false_failover", "False failover", "bg-warning-bg text-warning-fg"],
  ["no_failover", "No failover", "bg-muted text-fg"],
] as const;

const endReasons = [
  ["completed", "Completed", "bg-success-bg text-success-fg"],
  ["aborted", "Aborted", "bg-warning-bg text-warning-fg"],
  ["gate_failed", "Gate failed", "bg-warning-bg text-warning-fg"],
  ["error", "Error", "bg-danger-bg text-danger-fg"],
] as const;

const requestOutcomes = [
  ["ack", "Acknowledged", "bg-success-bg text-success-fg"],
  ["rejected", "Rejected", "bg-muted text-fg"],
  ["timeout", "Timed out", "bg-warning-bg text-warning-fg"],
  ["conn_error", "No connection", "bg-warning-bg text-warning-fg"],
  ["server_error", "Server error", "bg-danger-bg text-danger-fg"],
] as const;

// SCREENS 4.10.x item 2 and the R2 ruling 9: the colour never judges the decision, so
// Approved and Declined share the info kind; no success colour on any of the four.
const recommendationStates = [
  ["approved", "Approved", "bg-info-bg text-info-fg"],
  ["declined", "Declined", "bg-info-bg text-info-fg"],
  ["expired", "No decision", "bg-muted text-fg"],
  ["too_late", "Too late", "bg-warning-bg text-warning-fg"],
] as const;

const expectChip = (container: HTMLElement, word: string, classes: string) => {
  const chip = screen.getByText(word);
  expect(chip).toHaveClass("rounded-full", "text-label-sm", ...classes.split(" "));
  expect(container.querySelector("svg[aria-hidden]")).not.toBeNull();
};

test.each(phases)("PhaseChip %s shows an icon and %s", (phase, word, classes) => {
  const { container } = render(<PhaseChip phase={phase} />);
  expectChip(container, word, classes);
});

test.each(outcomes)("RunOutcomeChip %s shows an icon and %s", (outcome, word, classes) => {
  const { container } = render(<RunOutcomeChip outcome={outcome} />);
  expectChip(container, word, classes);
});

test.each(endReasons)("EndReasonChip %s shows an icon and %s", (reason, word, classes) => {
  const { container } = render(<EndReasonChip reason={reason} />);
  expectChip(container, word, classes);
});

test.each(requestOutcomes)("RequestOutcomeChip %s shows an icon and %s", (outcome, word, classes) => {
  const { container } = render(<RequestOutcomeChip outcome={outcome} />);
  expectChip(container, word, classes);
});

test.each(recommendationStates)("RecommendationChip %s shows an icon and %s", (state, word, classes) => {
  const { container } = render(<RecommendationChip state={state} />);
  expectChip(container, word, classes);
  expect(screen.getByText(word).className).not.toMatch(/success/);
});
