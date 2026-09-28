// @vitest-environment node
import { describe, expect, test } from "vitest";
import type { RequestDebug } from "../lib/api";
import { initialOutcome, outcomeReducer, type OutcomeEvent, type OutcomeState } from "./machine";
import { failureFor, rejectionFor, STILL_UNREACHABLE } from "./messages";

type Draft = { amount: string };
type Sent = { balance: string };
type State = OutcomeState<Draft, Sent>;
type Event = OutcomeEvent<Draft, Sent>;

const debug: RequestDebug = { method: "POST", path: "/api/transfers", status: null, kind: "timeout", code: null, requestId: null, transactionId: "id-1", elapsedMs: 5000, startedAtUtc: "t" };
const draft: Draft = { amount: "250.00" };
const run = (events: Event[], from: State = initialOutcome<Draft, Sent>()): State => events.reduce(outcomeReducer<Draft, Sent>, from);
const review = (newId = "id-1"): Event => ({ type: "review", draft, newId });
const toUnknown = [review(), { type: "submit" }, { type: "unknown", debug }] as Event[];

describe("every transition in SCREENS.md 2.1", () => {
  test("editing -> reviewing with a new ID, generated when the dialog opens", () => {
    expect(run([review("id-1")])).toMatchObject({ status: "reviewing", id: "id-1", draft });
  });

  test("reviewing -> editing on Back", () => {
    expect(run([review(), { type: "back" }])).toEqual({ status: "editing", carriedId: null });
  });

  test("reviewing -> submitting", () => {
    expect(run([review(), { type: "submit" }])).toMatchObject({ status: "submitting", id: "id-1" });
  });

  test("submitting -> sent", () => {
    expect(run([review(), { type: "submit" }, { type: "sent", sent: { balance: "1000.0000" } }])).toMatchObject({ status: "sent", sent: { balance: "1000.0000" } });
  });

  test("submitting -> rejected, then editing on the next edit", () => {
    const rejected = run([review(), { type: "submit" }, { type: "rejected", rejection: rejectionFor("transfer", "INSUFFICIENT_FUNDS"), debug }]);
    expect(rejected).toMatchObject({ status: "rejected", rejection: { field: "amount" } });
    expect(run([{ type: "edit" }], rejected)).toMatchObject({ status: "editing" });
  });

  test("submitting -> failed", () => {
    expect(run([review(), { type: "submit" }, { type: "failed", failure: failureFor("transfer", "DB_UNAVAILABLE"), debug }])).toMatchObject({
      status: "failed",
      failure: { title: "Transfer failed", message: "No money moved." },
    });
  });

  test("submitting -> unknown -> checking", () => {
    expect(run(toUnknown)).toMatchObject({ status: "unknown", message: null });
    expect(run([...toUnknown, { type: "check" }])).toMatchObject({ status: "checking", id: "id-1" });
  });

  test("checking -> sent", () => {
    expect(run([...toUnknown, { type: "check" }, { type: "check_sent", sent: { balance: "1000.0000" } }])).toMatchObject({ status: "sent", carriedId: null });
  });

  test("checking -> not_sent carries the ID", () => {
    expect(run([...toUnknown, { type: "check" }, { type: "check_not_sent" }])).toMatchObject({ status: "not_sent", id: "id-1", carriedId: "id-1" });
  });

  test("checking -> unknown says the service is still unreachable", () => {
    expect(run([...toUnknown, { type: "check" }, { type: "check_unknown", debug }])).toMatchObject({ status: "unknown", message: STILL_UNREACHABLE });
  });
});

describe("the transfer ID", () => {
  const notSent = run([...toUnknown, { type: "check" }, { type: "check_not_sent" }]);

  test("sending again after not_sent reuses the same ID (SCREENS.md 2.1.3)", () => {
    expect(run([review("id-2")], notSent)).toMatchObject({ status: "reviewing", id: "id-1" });
  });

  test("the carried ID survives Edit details, Back and a rejection", () => {
    const edited = run([{ type: "reset" }, review("id-2"), { type: "back" }, review("id-3")], notSent);
    expect(edited).toMatchObject({ status: "reviewing", id: "id-1" });
    const rejected = run([{ type: "submit" }, { type: "rejected", rejection: rejectionFor("transfer", "SAME_ACCOUNT"), debug }, review("id-4")], edited);
    expect(rejected).toMatchObject({ id: "id-1" });
  });

  test("a sent attempt clears the carried ID, so the next transfer is new", () => {
    const sent = run([review("id-9"), { type: "submit" }, { type: "sent", sent: { balance: "1.0000" } }, { type: "reset" }, review("id-10")], notSent);
    expect(sent).toMatchObject({ id: "id-10" });
  });

  test("a 409 conflict clears the carried ID; a 503 keeps it", () => {
    const conflict = run([review(), { type: "submit" }, { type: "failed", failure: failureFor("transfer", "IDEMPOTENCY_CONFLICT"), debug }, { type: "reset" }, review("id-11")], notSent);
    expect(conflict).toMatchObject({ id: "id-11" });
    const down = run([review(), { type: "submit" }, { type: "failed", failure: failureFor("transfer", "DB_UNAVAILABLE"), debug }, { type: "reset" }, review("id-12")], notSent);
    expect(down).toMatchObject({ id: "id-1" });
  });

  test("a 409 on a carried ID can be checked: the earlier attempt may have gone through (CC-052)", () => {
    const conflict = run([review(), { type: "submit" }, { type: "failed", failure: failureFor("transfer", "IDEMPOTENCY_CONFLICT", true), debug }], notSent);
    expect(run([{ type: "check" }], conflict)).toMatchObject({ status: "checking", id: "id-1" });
    expect(run([{ type: "check" }, { type: "check_sent", sent: { balance: "1.0000" } }], conflict)).toMatchObject({ status: "sent", id: "id-1", carriedId: null });
  });

  test("without a carried ID, each review gets the new ID", () => {
    expect(run([review("id-1"), { type: "back" }, review("id-2")])).toMatchObject({ id: "id-2" });
  });
});

describe("events that do not apply are ignored", () => {
  test.each<[string, Event[], Event]>([
    ["a second submit while submitting (double click)", [review(), { type: "submit" }], { type: "submit" }],
    ["submit while editing", [], { type: "submit" }],
    ["check while submitting", [review(), { type: "submit" }], { type: "check" }],
    ["a result while reviewing", [review()], { type: "unknown", debug }],
    ["review while unknown: no Send again before a check", toUnknown, review("id-2")],
    ["reset while unknown", toUnknown, { type: "reset" }],
    ["check after a 409 on a fresh ID", [review(), { type: "submit" }, { type: "failed", failure: failureFor("transfer", "IDEMPOTENCY_CONFLICT"), debug }], { type: "check" }],
    ["check after a 503", [review(), { type: "submit" }, { type: "failed", failure: failureFor("transfer", "DB_UNAVAILABLE", true), debug }], { type: "check" }],
  ])("%s", (_name, before, event) => {
    const state = run(before);
    expect(outcomeReducer(state, event)).toBe(state);
  });
});

describe("messages", () => {
  test("failed copy follows SCREENS.md 2.2", () => {
    expect(failureFor("transfer", "IDEMPOTENCY_CONFLICT").message).toBe("This transfer ID was already used for a different payment. Start a new transfer.");
    expect(failureFor("transfer", "UPSTREAM_UNAVAILABLE")).toMatchObject({ title: "Transfer failed", message: "No money moved. The account check couldn't run." });
    expect(failureFor("topup", "DB_UNAVAILABLE")).toMatchObject({ title: "Top-up failed", message: "No money moved." });
  });

  test("a 409 on a carried ID says the earlier attempt went through (CC-052)", () => {
    expect(failureFor("transfer", "IDEMPOTENCY_CONFLICT", true)).toMatchObject({
      title: "Not sent",
      message: "An earlier attempt with this ID went through after all, so this one was not sent. Check status to see what was paid.",
      checkable: true,
    });
    expect(failureFor("topup", "IDEMPOTENCY_CONFLICT", true)).toMatchObject({
      title: "Not sent",
      message: "An earlier attempt with this ID went through after all, so this top-up was not added. Check status to see what was added.",
      checkable: true,
    });
    expect(failureFor("transfer", "IDEMPOTENCY_CONFLICT", false).checkable).toBe(false);
    expect(failureFor("transfer", "DB_UNAVAILABLE", true)).toMatchObject({ title: "Transfer failed", checkable: false });
  });

  test("rejections point at the field that caused them", () => {
    expect(rejectionFor("transfer", "INSUFFICIENT_FUNDS").field).toBe("amount");
    expect(rejectionFor("transfer", "SAME_ACCOUNT").field).toBe("recipient");
    expect(rejectionFor("transfer", "ACCOUNT_NOT_FOUND").field).toBe("recipient");
    expect(rejectionFor("topup", "ACCOUNT_NOT_FOUND").field).toBeNull();
    expect(rejectionFor("transfer", "VALIDATION_ERROR").field).toBeNull();
  });
});

describe("a carried ID from the session list (review #2)", () => {
  test("a form that starts with a carried ID reviews with it, not a new one", () => {
    expect(run([review("id-2")], initialOutcome<Draft, Sent>("id-1"))).toMatchObject({ status: "reviewing", id: "id-1", carriedId: "id-1" });
  });
});
