/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** "true" starts MSW and turns the /api dev proxy off (Phase C). */
  readonly VITE_API_MOCK?: string;
  /** "true" shows debug detail outside dev builds (SCREENS.md 2.3). */
  readonly VITE_DEBUG?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
