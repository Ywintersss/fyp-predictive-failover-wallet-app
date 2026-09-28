import type { ErrorCode } from "../lib/api";
import { AMOUNT_MESSAGES } from "../lib/money";

export type MoneyKind = "transfer" | "topup";
export type FieldName = "recipient" | "amount" | "reference";
export type Rejection = { field: FieldName | null; message: string };
export type Failure = { code: ErrorCode; title: string; message: string };

const NOUN: Record<MoneyKind, string> = { transfer: "Transfer", topup: "Top-up" };

export const SENT_TITLE: Record<MoneyKind, string> = { transfer: "Transfer sent", topup: "Top-up added" };

/** Cause-neutral (CC-040 item 4): the same text fits a timeout, a dropped connection and a bad body. */
export const UNKNOWN_MESSAGE = "The service didn't confirm this request, so money may or may not have moved. Check status before sending again.";

/** SCREENS.md 2.1.4: T3 itself failed. */
export const STILL_UNREACHABLE = "Still can't reach the service. Check again in a moment.";

export const NOT_SENT_MESSAGE: Record<MoneyKind, string> = {
  transfer: "The service has no record of this transfer, so no money moved. You can send it again.",
  topup: "The service has no record of this top-up, so no money moved. You can top up again.",
};

/**
 * CC-052, CC-061: a 409 on a carried ID most likely means the first attempt committed late with
 * its own details. Money probably moved, so it is unknown, never failed.
 */
export const CARRIED_CONFLICT_TITLE = "Not sent";
export const CARRIED_CONFLICT: Record<MoneyKind, string> = {
  transfer: "An earlier attempt with this ID went through after all, so this one was not sent. Check status to see what was paid.",
  topup: "An earlier attempt with this ID went through after all, so this top-up was not added. Check status to see what was added.",
};

/** SCREENS.md 2.2, failed rows. "No money moved" because the server said so for certain. */
export const failureFor = (kind: MoneyKind, code: ErrorCode): Failure => {
  const title = `${NOUN[kind]} failed`;
  if (code === "IDEMPOTENCY_CONFLICT") {
    const message =
      kind === "transfer"
        ? "This transfer ID was already used for a different payment. Start a new transfer."
        : "This top-up ID was already used for a different top-up. Start a new top-up.";
    return { code, title, message };
  }
  if (code === "UPSTREAM_UNAVAILABLE") return { code, title, message: "No money moved. The account check couldn't run." };
  return { code, title, message: "No money moved." };
};

/** SCREENS.md 2.2, rejected rows: errors land on the field that caused them. */
export const rejectionFor = (kind: MoneyKind, code: ErrorCode): Rejection => {
  switch (code) {
    case "INSUFFICIENT_FUNDS":
      return { field: "amount", message: AMOUNT_MESSAGES.over_balance };
    case "SAME_ACCOUNT":
      return { field: "recipient", message: "You can't send money to the account it comes from. Choose another recipient." };
    case "CURRENCY_MISMATCH":
      return { field: "recipient", message: "This account uses a different currency. Choose an account that uses RM." };
    case "ACCOUNT_NOT_FOUND":
      return kind === "transfer"
        ? { field: "recipient", message: "No account with that ID. Check the ID and choose again." }
        : { field: null, message: "This account no longer exists. Pick another account." };
    default:
      return { field: null, message: "The service didn't accept these details. Check them and review again." };
  }
};
