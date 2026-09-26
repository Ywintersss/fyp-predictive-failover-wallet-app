// @vitest-environment node
import { describe, expect, test } from "vitest";
import {
  AMOUNT_MESSAGES,
  MoneyFormatError,
  TOPUP_CAP_SEN,
  apiMoneyToSen,
  checkAmount,
  formatMoney,
  formatSignedMoney,
  normaliseAmountInput,
  parseAmountInput,
  senToApiAmount,
} from "./money";

const NBSP = " ";

describe("parseAmountInput", () => {
  test.each([
    ["250", 25000n],
    ["250.5", 25050n],
    ["250.50", 25050n],
    ["1,250.50", 125050n],
    [" 250 ", 25000n],
    [".5", 50n],
    ["1.", 100n],
    ["007", 700n],
    ["0.01", 1n],
    ["999999999999999.99", 99999999999999999n],
    ["12,345,678.9", 1234567890n],
    ["1,000", 100000n],
  ])("accepts %j as %s sen", (raw, sen) => {
    expect(parseAmountInput(raw)).toEqual({ ok: true, sen });
  });

  test.each([
    ["", "empty"],
    ["   ", "empty"],
    [".", "invalid"],
    ["abc", "invalid"],
    ["1.2.3", "invalid"],
    ["-5", "invalid"],
    ["1e3", "invalid"],
    ["１", "invalid"],
    ["1٤", "invalid"],
    ["250.555", "too_many_decimals"],
    ["0", "zero"],
    ["0.00", "zero"],
    ["1000000000000000", "too_large"],
    ["12,50", "invalid"],
    ["1,2,3", "invalid"],
    ["1 2", "invalid"],
    [",250", "invalid"],
    ["1,250,5.00", "invalid"],
  ])("rejects %j as %s", (raw, error) => {
    expect(parseAmountInput(raw)).toEqual({ ok: false, error });
  });

  test("adds in sen without float error", () => {
    const a = parseAmountInput("0.1");
    const b = parseAmountInput("0.2");
    if (!a.ok || !b.ok) throw new Error("parse failed");
    expect(senToApiAmount(a.sen + b.sen)).toBe("0.30");
  });
});

describe("apiMoneyToSen", () => {
  test.each([
    ["1250.0000", 125000n],
    ["1250", 125000n],
    ["0.01", 1n],
    ["1250.0050", 125000n],
    ["0.0099", 0n],
  ])("%s is %s sen, flooring sub-sen digits", (value, sen) => {
    expect(apiMoneyToSen(value)).toBe(sen);
  });

  test.each(["", "1e3", "-1", "250.12345", "NaN", " 1"])("throws MoneyFormatError for %j", (value) => {
    expect(() => apiMoneyToSen(value)).toThrow(MoneyFormatError);
  });
});

describe("senToApiAmount", () => {
  test.each([
    [0n, "0.00"],
    [1n, "0.01"],
    [25050n, "250.50"],
    [99999999999999999n, "999999999999999.99"],
  ])("%s sen is %s", (sen, text) => {
    expect(senToApiAmount(sen)).toBe(text);
  });

  test("never produces a negative amount", () => {
    expect(() => senToApiAmount(-1n)).toThrow(RangeError);
  });
});

test("normaliseAmountInput formats valid input to 2 decimals and leaves the rest alone", () => {
  expect(normaliseAmountInput("250.5")).toBe("250.50");
  expect(normaliseAmountInput("1,000")).toBe("1000.00");
  expect(normaliseAmountInput("abc")).toBe("abc");
  expect(normaliseAmountInput("250.555")).toBe("250.555");
});

describe("formatMoney", () => {
  test.each([
    ["1234567.8900", `RM${NBSP}1,234,567.89`],
    ["250", `RM${NBSP}250.00`],
    ["0.0050", `RM${NBSP}0.00`],
    ["0.0099", `RM${NBSP}0.00`],
    ["0.015", `RM${NBSP}0.01`],
    ["1250.0050", `RM${NBSP}1,250.00`],
  ])("%s displays as %j (truncated to whole sen, never rounded up)", (value, text) => {
    expect(formatMoney(value)).toBe(text);
  });

  test.each(["", "abc", "1e3", "1,000"])("throws for %j", (value) => {
    expect(() => formatMoney(value)).toThrow(MoneyFormatError);
  });

  test("the displayed balance never exceeds what checkAmount lets you spend", () => {
    for (const balance of ["1250.0050", "0.0099", "999.9999", "10.0100"]) {
      const shownSen = BigInt(formatMoney(balance).replace(/[^0-9]/g, ""));
      expect(shownSen, balance).toBe(apiMoneyToSen(balance));
    }
  });

  test("signed amounts truncate too", () => {
    expect(formatSignedMoney("250.0099", "+")).toBe(`+RM${NBSP}250.00`);
  });

  test("signed amounts carry the sign in the text (DESIGN.md 7.6)", () => {
    expect(formatSignedMoney("250.0000", "+")).toBe(`+RM${NBSP}250.00`);
    expect(formatSignedMoney("250.0000", "-")).toBe(`-RM${NBSP}250.00`);
  });
});

describe("checkAmount", () => {
  test("returns the API amount with exactly 2 decimals", () => {
    expect(checkAmount("250.5")).toEqual({ ok: true, sen: 25050n, apiAmount: "250.50" });
  });

  test("the top-up cap of RM 10,000.00 is inclusive", () => {
    expect(checkAmount("10000.00", { capSen: TOPUP_CAP_SEN }).ok).toBe(true);
    expect(checkAmount("10000.01", { capSen: TOPUP_CAP_SEN })).toEqual({ ok: false, message: AMOUNT_MESSAGES.over_cap });
  });

  test("a sub-sen balance never rounds up into spendable money", () => {
    expect(checkAmount("1250.00", { balance: "1250.0050" }).ok).toBe(true);
    expect(checkAmount("1250.01", { balance: "1250.0050" })).toEqual({ ok: false, message: AMOUNT_MESSAGES.over_balance });
  });

  test("an unknown balance skips the balance check", () => {
    expect(checkAmount("5", { balance: null }).ok).toBe(true);
  });

  test("parse errors map to their message", () => {
    expect(checkAmount("0")).toEqual({ ok: false, message: AMOUNT_MESSAGES.zero });
    expect(AMOUNT_MESSAGES.over_balance).toBe("Not enough money in this account. Lower the amount or top up first.");
  });
});
