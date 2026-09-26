/** Middle truncation for IDs (DESIGN.md 10.3): 3f2a9c…81be. Short IDs are shown whole. */
export const middleTruncate = (id: string): string => (id.length <= 12 ? id : `${id.slice(0, 6)}…${id.slice(-4)}`);
