export type Flags = { debug: boolean; mock: boolean };
export type FlagEnv = { DEV: boolean; VITE_DEBUG?: string; VITE_API_MOCK?: string };

/**
 * SCREENS.md 2.3: debug detail and the mock API are separate flags, so dev mode against the
 * real stack still shows debug detail without mocks.
 */
export const resolveFlags = (env: FlagEnv): Flags => ({
  debug: env.DEV || env.VITE_DEBUG === "true",
  mock: env.VITE_API_MOCK === "true",
});

export const flags: Flags = resolveFlags(import.meta.env);
