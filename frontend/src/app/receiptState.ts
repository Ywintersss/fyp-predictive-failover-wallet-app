import type { Transaction } from "../lib/api";

/**
 * Router state on every link to /activity/:id. knownSent says the transaction exists, so a
 * Q4 404 means the replica has not caught up (SCREENS.md 4.5). receipt skips Q4 entirely.
 */
export type ReceiptLinkState = { knownSent: true; receipt?: Transaction };

export const isReceiptLinkState = (state: unknown): state is ReceiptLinkState =>
  typeof state === "object" && state !== null && "knownSent" in state && state.knownSent === true;
