import { useCallback, useEffect, useState } from "react";

export type ThemeChoice = "system" | "light" | "dark";
export type ResolvedTheme = "light" | "dark";

export const THEME_STORAGE_KEY = "vl-theme";
const DARK_QUERY = "(prefers-color-scheme: dark)";

const isThemeChoice = (value: unknown): value is ThemeChoice =>
  value === "system" || value === "light" || value === "dark";

/** Reads the saved choice. Storage can throw (private mode), so failures fall back to System. */
export const readThemeChoice = (): ThemeChoice => {
  try {
    const stored = window.localStorage.getItem(THEME_STORAGE_KEY);
    return isThemeChoice(stored) ? stored : "system";
  } catch (error) {
    console.warn("Theme: localStorage is unavailable, using System", error);
    return "system";
  }
};

/** Saves the choice. Returns false, with a console warning, when storage refuses. */
export const saveThemeChoice = (choice: ThemeChoice): boolean => {
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, choice);
    return true;
  } catch (error) {
    console.warn("Theme: could not save the theme choice", error);
    return false;
  }
};

export const resolveTheme = (choice: ThemeChoice, prefersDark: boolean): ResolvedTheme =>
  choice === "system" ? (prefersDark ? "dark" : "light") : choice;

export const applyTheme = (theme: ResolvedTheme): void => {
  document.documentElement.setAttribute("data-theme", theme);
};

/** Current choice plus a setter. System follows the OS setting live (DESIGN.md 11.3). */
export const useTheme = (): { choice: ThemeChoice; setChoice: (choice: ThemeChoice) => void } => {
  const [choice, setChoiceState] = useState<ThemeChoice>(readThemeChoice);

  useEffect(() => {
    const media = window.matchMedia(DARK_QUERY);
    applyTheme(resolveTheme(choice, media.matches));
    if (choice !== "system") return undefined;
    const onChange = (event: MediaQueryListEvent) => applyTheme(event.matches ? "dark" : "light");
    media.addEventListener("change", onChange);
    return () => media.removeEventListener("change", onChange);
  }, [choice]);

  const setChoice = useCallback((next: ThemeChoice) => {
    saveThemeChoice(next);
    setChoiceState(next);
  }, []);

  return { choice, setChoice };
};
