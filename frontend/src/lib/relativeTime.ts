const relative = new Intl.RelativeTimeFormat("en-MY", { numeric: "auto" });

// Each unit and how many of it make the next one up.
const STEPS: ReadonlyArray<[Intl.RelativeTimeFormatUnit, number]> = [
  ["second", 60],
  ["minute", 60],
  ["hour", 24],
  ["day", 7],
  ["week", 4.345],
  ["month", 12],
];

/** "2 minutes ago", "yesterday". Only the notification list uses relative time (SCREENS.md 1.3.3). */
export const formatRelative = (iso: string, now: Date): string => {
  const then = Date.parse(iso);
  if (Number.isNaN(then)) {
    console.error("formatRelative: not an ISO 8601 value", iso);
    return "Unknown time";
  }
  let value = (then - now.getTime()) / 1000;
  for (const [unit, size] of STEPS) {
    // `|| 0` turns -0 into 0, so "just now" reads "now" and not "0 seconds ago".
    if (Math.abs(value) < size) return relative.format(Math.round(value) || 0, unit);
    value /= size;
  }
  return relative.format(Math.round(value) || 0, "year");
};
