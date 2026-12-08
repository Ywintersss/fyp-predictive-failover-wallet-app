import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig, loadEnv } from "vite";
import { apiProxy, demoProxyNote, demoProxyNotePlugin, resolveApiTarget, resolveDemoTarget } from "./vite.proxy";

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "VITE_");
  // Server-side only: loadEnv with the WALLET_ prefix reads the environment and .env files,
  // and nothing with this prefix is ever defined for the client bundle (D192).
  const serverEnv = loadEnv(mode, process.cwd(), "WALLET_");
  const apiTarget = resolveApiTarget(serverEnv.WALLET_API_TARGET);
  const demoTarget = resolveDemoTarget(serverEnv.WALLET_DEMO_TARGET);
  // `vite --mode mock` (npm run dev:mock) turns mocks on without an .env file (CC-041).
  const mockMode = mode === "mock";
  return {
    plugins: [react(), tailwindcss(), demoProxyNotePlugin(demoProxyNote(mockMode || env.VITE_API_MOCK === "true", demoTarget))],
    define: mockMode ? { "import.meta.env.VITE_API_MOCK": JSON.stringify("true") } : {},
    server: { proxy: apiProxy(mockMode || env.VITE_API_MOCK === "true", apiTarget, demoTarget) },
  };
});
