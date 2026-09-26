/**
 * Money helpers (SCREENS.md 1.2). Money stays a decimal string end to end.
 * Comparisons use integer sen as BigInt. Nothing here converts money to a JavaScript number.
 */

export class MoneyFormatError extends Error {
  constructor(value: string) {
    super(`Not a decimal money string: "${value}"`);
    this.name = "MoneyFormatError";
  }
}

/** RM 10,000.00 per top-up (SCREENS.md 4.3). */
export const TOPUP_CAP_SEN = 1_000_000n;

const MAX_INTEGER_DIGITS = 15; // NUMERIC(19,4) holds 15 integer digits
const API_MONEY = /^(0|[1-9][0-9]*)(?:\.([0-9]{1,4}))?$/;
const DISPLAY_MONEY = /^-?(0|[1-9][0-9]*)(?:\.[0-9]+)?$/;
// [0-9], not \d, so full-width and other Unicode digits are rejected (CC-021).
const INPUT_MONEY = /^([0-9]*)(?:\.([0-9]*))?$/;
const THOUSANDS_GROUPED = /^[0-9]{1,3}(?:,[0-9]{3})+(?:\.[0-9]*)?$/;

export type AmountError = "empty" | "invalid" | "too_many_decimals" | "zero" | "too_large";
export type AmountParse = { ok: true; sen: bigint } | { ok: false; error: AmountError };

export const AMOUNT_MESSAGES: Record<AmountError | "over_balance" | "over_cap", string> = {
  empty: "Enter an amount.",
  invalid: "Enter an amount like 250.00.",
  too_many_decimals: "Use at most 2 decimal places.",
  zero: "Enter an amount above RM 0.00.",
  too_large: "That amount is too large. Enter a smaller amount.",
  over_balance: "Not enough money in this account. Lower the amount or top up first.",
  over_cap: "Top-ups are limited to RM 10,000.00. Lower the amount.",
};

/**
 * Parses what a person typed; the result is whole sen. Outer spaces are ignored. Commas are
 * accepted only as thousands separators ("1,250.50"): anything else ("12,50", "1 2") is
 * ambiguous and rejected, because guessing could move 100 times the intended amount.
 */
export const parseAmountInput = (raw: string): AmountParse => {
  const trimmed = raw.trim();
  if (trimmed === "") return { ok: false, error: "empty" };
  if (/\s/.test(trimmed)) return { ok: false, error: "invalid" };
  if (trimmed.includes(",") && !THOUSANDS_GROUPED.test(trimmed)) return { ok: false, error: "invalid" };
  const cleaned = trimmed.replace(/,/g, "");
  const match = INPUT_MONEY.exec(cleaned);
  const whole = match?.[1] ?? "";
  const fraction = match?.[2] ?? "";
  if (!match || (whole === "" && fraction === "")) return { ok: false, error: "invalid" };
  if (fraction.length > 2) return { ok: false, error: "too_many_decimals" };
  const wholeDigits = whole.replace(/^0+(?=[0-9])/, "");
  if (wholeDigits.length > MAX_INTEGER_DIGITS) return { ok: false, error: "too_large" };
  const sen = BigInt(wholeDigits === "" ? "0" : wholeDigits) * 100n + BigInt(fraction.padEnd(2, "0"));
  return sen === 0n ? { ok: false, error: "zero" } : { ok: true, sen };
};

/** Converts an API money string (up to 4 places) to sen. Critical: floors, so sub-sen never becomes spendable. */
export const apiMoneyToSen = (value: string): bigint => {
  const match = API_MONEY.exec(value);
  if (!match) throw new MoneyFormatError(value);
  const fraction = (match[2] ?? "").padEnd(4, "0");
  return BigInt(match[1] ?? "0") * 100n + BigInt(fraction.slice(0, 2));
};

/** Formats sen for the API: exactly 2 decimals (SCREENS.md 1.2.4). */
export const senToApiAmount = (sen: bigint): string => {
  if (sen < 0n) throw new RangeError("Amounts sent to the API are never negative");
  const whole = sen / 100n;
  const cents = sen % 100n;
  return `${whole.toString()}.${cents.toString().padStart(2, "0")}`;
};

/** On blur: valid input becomes "250.50"; anything else is left as typed so the error stays visible. */
export const normaliseAmountInput = (raw: string): string => {
  const parsed = parseAmountInput(raw);
  return parsed.ok ? senToApiAmount(parsed.sen) : raw;
};

// Critical: truncate to whole sen, matching apiMoneyToSen. Rounding up would show a balance
// the spend check then refuses (1250.0050 would read as RM 1,250.01).
const displayFormatter = new Intl.NumberFormat("en-MY", { style: "currency", currency: "MYR", roundingMode: "trunc" });
const signedFormatter = new Intl.NumberFormat("en-MY", {
  style: "currency",
  currency: "MYR",
  signDisplay: "always",
  roundingMode: "trunc",
});

/** Intl formats the decimal string directly, so no float conversion happens (SCREENS.md 1.2.2). */
export const formatMoney = (value: string): string => {
  if (!DISPLAY_MONEY.test(value)) throw new MoneyFormatError(value);
  return displayFormatter.format(value as Intl.StringNumericLiteral);
};

/** signDisplay "always" adds the "+"; only the "-" is written into the string. */
export const formatSignedMoney = (value: string, sign: "+" | "-"): string => {
  if (!API_MONEY.test(value)) throw new MoneyFormatError(value);
  return signedFormatter.format((sign === "-" ? `-${value}` : value) as Intl.StringNumericLiteral);
};

export type AmountLimits = { balance?: string | null; capSen?: bigint };
export type AmountCheck = { ok: true; sen: bigint; apiAmount: string } | { ok: false; message: string };

/** Client-side checks before review. The server repeats every check and is the one that counts. */
export const checkAmount = (raw: string, limits: AmountLimits = {}): AmountCheck => {
  const parsed = parseAmountInput(raw);
  if (!parsed.ok) return { ok: false, message: AMOUNT_MESSAGES[parsed.error] };
  if (limits.capSen !== undefined && parsed.sen > limits.capSen) {
    return { ok: false, message: AMOUNT_MESSAGES.over_cap };
  }
  if (limits.balance != null && parsed.sen > apiMoneyToSen(limits.balance)) {
    return { ok: false, message: AMOUNT_MESSAGES.over_balance };
  }
  return { ok: true, sen: parsed.sen, apiAmount: senToApiAmount(parsed.sen) };
};
