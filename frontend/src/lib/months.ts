// Q5 counts months in Malaysia time (G5), so the month list and the export dates do too.
const TIME_ZONE = "Asia/Kuala_Lumpur";
const klDate = new Intl.DateTimeFormat("en-CA", { timeZone: TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit" });
const label = new Intl.DateTimeFormat("en-MY", { month: "long", year: "numeric", timeZone: "UTC" });

/** "YYYY-MM-DD" in Malaysia time. */
export const todayKl = (now: Date): string => klDate.format(now);

/** "YYYY-MM" in Malaysia time. */
export const currentMonthKl = (now: Date): string => todayKl(now).slice(0, 7);

/** The current month and the (count - 1) before it, newest first. */
export const recentMonths = (now: Date, count: number): string[] => {
  const [year = 1970, month = 1] = currentMonthKl(now)
    .split("-")
    .map((part) => parseInt(part, 10));
  return Array.from({ length: count }, (_, offset) => {
    const index = year * 12 + (month - 1) - offset;
    const y = Math.floor(index / 12);
    const m = (index % 12) + 1;
    return `${y}-${String(m).padStart(2, "0")}`;
  });
};

export const monthLabel = (month: string): string => label.format(new Date(`${month}-01T00:00:00Z`));

export const monthStart = (month: string): string => `${month}-01`;
