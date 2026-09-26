import { useSyncExternalStore } from "react";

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

/*
 * One shared theme store for the whole page (CC-038). Every ThemeToggle reads the same
 * choice, and a single OS listener exists, only while the choice is System and something
 * is subscribed.
 */
let currentChoice: ThemeChoice | null = null;
const listeners = new Set<() => void>();
let stopFollowingSystem: (() => void) | null = null;

const getChoice = (): ThemeChoice => {
  currentChoice ??= readThemeChoice();
  return currentChoice;
};

const followSystemIfNeeded = (): void => {
  stopFollowingSystem?.();
  stopFollowingSystem = null;
  if (getChoice() !== "system" || listeners.size === 0) return;
  const media = window.matchMedia(DARK_QUERY);
  const onChange = (event: MediaQueryListEvent) => applyTheme(event.matches ? "dark" : "light");
  media.addEventListener("change", onChange);
  stopFollowingSystem = () => media.removeEventListener("change", onChange);
};

const subscribe = (listener: () => void): (() => void) => {
  listeners.add(listener);
  if (listeners.size === 1) {
    applyTheme(resolveTheme(getChoice(), window.matchMedia(DARK_QUERY).matches));
    followSystemIfNeeded();
  }
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) followSystemIfNeeded();
  };
};

/** Saves, applies and broadcasts a new choice to every subscriber. */
export const setThemeChoice = (next: ThemeChoice): void => {
  saveThemeChoice(next);
  currentChoice = next;
  applyTheme(resolveTheme(next, window.matchMedia(DARK_QUERY).matches));
  followSystemIfNeeded();
  listeners.forEach((listener) => listener());
};

/** Current choice plus a setter. System follows the OS setting live (DESIGN.md 11.3). */
export const useTheme = (): { choice: ThemeChoice; setChoice: (choice: ThemeChoice) => void } => {
  const choice = useSyncExternalStore(subscribe, getChoice);
  return { choice, setChoice: setThemeChoice };
};
