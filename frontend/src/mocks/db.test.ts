// @vitest-environment node
import { describe, expect, test } from "vitest";
import { createMockDb } from "./db";
import { FIXTURE_IDS } from "./fixtures";

const { aisyah, daniel, hana } = FIXTURE_IDS;
const TRANSFER_ID = "7f1c2b3a-4d5e-4f60-8a71-b2c3d4e5f607";
const transferBody = (overrides: Record<string, unknown> = {}) => ({
  id: TRANSFER_ID,
  from_account_id: aisyah,
  to_account_id: daniel,
  amount: "250.00",
  reference: "Rent",
  ...overrides,
});

describe("transfers", () => {
  test("a transfer moves money on the primary and returns 201 with 4-decimal amounts", () => {
    const db = createMockDb();
    const result = db.transfer(transferBody());
    expect(result).toMatchObject({ ok: true, status: 201, body: { amount: "250.0000", from_balance_after: "1000.0000" } });
    expect(db.getAccount(daniel, "primary")?.balance).toBe("1080.5000");
  });

  test("the same ID and payload returns 200 and the original result, and moves nothing", () => {
    const db = createMockDb();
    const first = db.transfer(transferBody());
    const repeat = db.transfer(transferBody({ amount: "250.0" }));
    expect(repeat).toEqual({ ...first, status: 200 });
    expect(db.getAccount(aisyah, "primary")?.balance).toBe("1000.0000");
  });

  test("the same ID with a different payload is 409 IDEMPOTENCY_CONFLICT", () => {
    const db = createMockDb();
    db.transfer(transferBody());
    expect(db.transfer(transferBody({ amount: "10.00" }))).toMatchObject({ ok: false, status: 409, code: "IDEMPOTENCY_CONFLICT" });
  });

  test.each([
    [{ amount: "5000.00" }, 422, "INSUFFICIENT_FUNDS"],
    [{ to_account_id: aisyah }, 422, "SAME_ACCOUNT"],
    [{ to_account_id: "0f0e0d0c-0b0a-4908-8706-050403020100" }, 404, "ACCOUNT_NOT_FOUND"],
    [{ amount: "1.234" }, 422, "VALIDATION_ERROR"],
    [{ amount: 250 }, 422, "VALIDATION_ERROR"],
    [{ amount: "0.00" }, 422, "VALIDATION_ERROR"],
    [{ reference: "x".repeat(141) }, 422, "VALIDATION_ERROR"],
    [{ id: "not-a-uuid" }, 422, "VALIDATION_ERROR"],
  ])("%j is rejected with %s %s and writes nothing", (overrides, status, code) => {
    const db = createMockDb();
    expect(db.transfer(transferBody(overrides))).toMatchObject({ ok: false, status, code });
    expect(db.getAccount(aisyah, "primary")?.balance).toBe("1250.0000");
  });

  test("the recipient gets an unread notification", () => {
    const db = createMockDb();
    db.transfer(transferBody());
    const page = db.notifications(daniel, 20, null);
    expect(page.ok && page.body.items[0]?.message).toBe("Aisyah Rahman sent you RM\u00a0250.00");
    expect(page.ok && page.body.unread_count).toBe(1);
  });
});

describe("top-ups and accounts", () => {
  const TOPUP_ID = "8a2b3c4d-5e6f-4a70-9b81-c2d3e4f50617";

  test("a top-up adds money and returns balance_after and updated_at", () => {
    const db = createMockDb();
    const result = db.topup({ id: TOPUP_ID, account_id: hana, amount: "500.00" });
    expect(result).toMatchObject({ ok: true, status: 201, body: { balance_after: "500.0000" } });
    expect(result.ok && result.body.updated_at).toBe(db.getAccount(hana, "primary")?.updated_at);
  });

  test("a top-up above RM 10,000.00 is a validation error", () => {
    const db = createMockDb();
    expect(db.topup({ id: TOPUP_ID, account_id: hana, amount: "10000.01" })).toMatchObject({ ok: false, code: "VALIDATION_ERROR" });
  });

  test("an account opened with a client ID can be repeated safely", () => {
    const db = createMockDb();
    const body = { id: "9b3c4d5e-6f70-4b81-8c92-d3e4f5061728", owner_name: "Farah Aziz", currency: "MYR" };
    expect(db.createAccount(body)).toMatchObject({ ok: true, status: 201, body: { id: body.id, balance: "0.0000" } });
    expect(db.createAccount(body)).toMatchObject({ ok: true, status: 200 });
    expect(db.createAccount({ ...body, owner_name: "Someone Else" })).toMatchObject({ ok: false, status: 409 });
  });
});

describe("queries", () => {
  test("Q1 with q keeps accounts whose name contains q, ignoring case, with % as plain text", () => {
    const db = createMockDb();
    const found = db.listAccounts(50, null, "RAVI");
    expect(found.ok && found.body.items.map((item) => item.id)).toEqual([FIXTURE_IDS.ravi]);
    const none = db.listAccounts(50, null, "%");
    expect(none.ok && none.body.items).toEqual([]);
  });

  test("history pages newest first, 20 at a time, with a cursor", () => {
    const db = createMockDb();
    const first = db.history(aisyah, null, 20, null);
    expect(first.ok && first.body.items).toHaveLength(20);
    const cursor = first.ok ? first.body.next_cursor : null;
    expect(cursor).not.toBeNull();
    const second = db.history(aisyah, null, 20, cursor);
    expect(second.ok && second.body.items).toHaveLength(4);
    expect(second.ok && second.body.next_cursor).toBeNull();
  });

  test("direction in covers received transfers and top-ups; out covers sent transfers (G10)", () => {
    const db = createMockDb();
    const inRows = db.history(aisyah, "in", 100, null);
    const outRows = db.history(aisyah, "out", 100, null);
    expect(inRows.ok && new Set(inRows.body.items.map((row) => row.direction))).toEqual(new Set(["received", "topup"]));
    expect(outRows.ok && new Set(outRows.body.items.map((row) => row.direction))).toEqual(new Set(["sent"]));
  });

  test("money in includes top-ups", () => {
    const db = createMockDb();
    const month = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kuala_Lumpur", year: "numeric", month: "2-digit" }).format(new Date());
    db.topup({ id: "8a2b3c4d-5e6f-4a70-9b81-c2d3e4f50617", account_id: hana, amount: "75.00" });
    expect(db.summary(hana, month)).toMatchObject({ ok: true, body: { money_in: "75.0000", money_out: "0.0000", time_zone: "Asia/Kuala_Lumpur" } });
  });

  test("an unknown account is a 404 on the query endpoints", () => {
    const db = createMockDb();
    expect(db.history("0f0e0d0c-0b0a-4908-8706-050403020100", null, 20, null)).toMatchObject({ ok: false, status: 404 });
  });

  test("recent recipients are distinct, newest first, and exclude top-ups", () => {
    const db = createMockDb();
    const list = db.recipients(aisyah, 5);
    expect(list.ok ? list.body.items.map((item) => item.owner_name) : []).toEqual(["Mei Ling Wong", "Ravi Kumar"]);
  });
});

describe("replica", () => {
  test("the replica follows the primary after each write", () => {
    const db = createMockDb();
    db.transfer(transferBody());
    expect(db.getAccount(aisyah, "replica")?.balance).toBe("1000.0000");
  });

  test("a paused replica keeps the older balance and updated_at until it resumes", () => {
    const db = createMockDb();
    const before = db.getAccount(aisyah, "replica");
    db.setReplicaPaused(true);
    db.transfer(transferBody());
    expect(db.getAccount(aisyah, "replica")).toEqual(before);
    expect(db.getTransaction(TRANSFER_ID, "replica")).toBeUndefined();
    expect(db.getTransaction(TRANSFER_ID, "primary")?.to_name).toBe("Daniel Tan");
    db.setReplicaPaused(false);
    expect(db.getAccount(aisyah, "replica")?.balance).toBe("1000.0000");
  });
});
