// ISO 8601 with an offset, as the API sends TIMESTAMPTZ (SCREENS.md 1.3), up to 9 fraction digits.
const ISO_INSTANT = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2})(?:\.(\d{1,9}))?(Z|[+-]\d{2}:\d{2})$/;

/**
 * Nanoseconds since the epoch as BigInt. Critical: keeps microseconds, which Date.parse drops,
 * so two writes in the same millisecond still order correctly for read-your-writes.
 */
export const instantToNanos = (iso: string): bigint => {
  const match = ISO_INSTANT.exec(iso);
  const seconds = match ? Date.parse(`${match[1] ?? ""}${match[3] ?? ""}`) : Number.NaN;
  if (!match || Number.isNaN(seconds)) throw new RangeError(`Not an ISO 8601 instant: "${iso}"`);
  return BigInt(seconds) * 1_000_000n + BigInt((match[2] ?? "").padEnd(9, "0"));
};

export const compareInstants = (a: string, b: string): -1 | 0 | 1 => {
  const left = instantToNanos(a);
  const right = instantToNanos(b);
  return left < right ? -1 : left > right ? 1 : 0;
};
