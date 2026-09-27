export type StorageArea = "local" | "session";

const areaOf = (area: StorageArea): Storage => (area === "local" ? window.localStorage : window.sessionStorage);

/** Storage can throw (private mode, blocked site data). Failures warn and read as "nothing saved". */
export const readStorage = (area: StorageArea, key: string): string | null => {
  try {
    return areaOf(area).getItem(key);
  } catch (error) {
    console.warn(`Storage: could not read "${key}"`, error);
    return null;
  }
};

/** Writes, or removes when value is null. Returns false, with a warning, when storage refuses. */
export const writeStorage = (area: StorageArea, key: string, value: string | null): boolean => {
  try {
    if (value === null) areaOf(area).removeItem(key);
    else areaOf(area).setItem(key, value);
    return true;
  } catch (error) {
    console.warn(`Storage: could not write "${key}"`, error);
    return false;
  }
};
