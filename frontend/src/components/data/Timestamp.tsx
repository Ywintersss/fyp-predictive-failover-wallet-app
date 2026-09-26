const localFormat = new Intl.DateTimeFormat("en-MY", { dateStyle: "medium", timeStyle: "short" });
const utcFormat = new Intl.DateTimeFormat("en-MY", { dateStyle: "medium", timeStyle: "medium", timeZone: "UTC" });

/** Local time, with the UTC value in a tooltip (SCREENS.md 1.3). */
export const Timestamp = ({ iso, className }: { iso: string; className?: string }) => {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    console.error("Timestamp: not an ISO 8601 value", iso);
    return <span className={className}>Unknown time</span>;
  }
  return (
    <time dateTime={iso} title={`${utcFormat.format(date)} UTC`} className={className}>
      {localFormat.format(date)}
    </time>
  );
};
