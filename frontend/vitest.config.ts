import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [react()],
  test: {
    environment: "jsdom",
    setupFiles: ["./src/test/setup.ts"],
    include: ["src/**/*.test.{ts,tsx}", "*.test.ts"],
    restoreMocks: true,
    // Request logs (SCREENS.md 2.3) are on in dev builds; keep them out of test output.
    onConsoleLog: (log) => (log.startsWith("[api]") ? false : undefined),
  },
});
