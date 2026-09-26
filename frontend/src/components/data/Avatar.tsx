export const initials = (name: string): string => {
  const letters = name
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word[0]?.toUpperCase() ?? "")
    .join("");
  return letters || "?";
};

/** Initials on accent-subtle, radius full (DESIGN.md 10.3). */
export const Avatar = ({ name }: { name: string }) => (
  <span role="img" aria-label={name} className="inline-flex size-control-sm shrink-0 items-center justify-center rounded-full bg-accent-subtle text-label-md text-accent-text">
    {initials(name)}
  </span>
);
