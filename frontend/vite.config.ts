import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig, loadEnv } from "vite";
import { apiProxy } from "./vite.proxy";

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "VITE_");
  // `vite --mode mock` (npm run dev:mock) turns mocks on without an .env file (CC-041).
  const mockMode = mode === "mock";
  return {
    plugins: [react(), tailwindcss()],
    define: mockMode ? { "import.meta.env.VITE_API_MOCK": JSON.stringify("true") } : {},
    server: { proxy: apiProxy(mockMode || env.VITE_API_MOCK === "true") },
  };
});
