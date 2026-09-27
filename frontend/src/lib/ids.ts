/** Middle truncation for IDs (DESIGN.md 10.3): 3f2a9c…81be. Short IDs are shown whole. */
export const middleTruncate = (id: string): string => (id.length <= 12 ? id : `${id.slice(0, 6)}…${id.slice(-4)}`);

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** A full UUID, as pasted. No trimming: the caller decides what to do with spaces. */
export const isUuid = (value: string): boolean => UUID.test(value);
