import "@fontsource-variable/plus-jakarta-sans";
import "@fontsource-variable/jetbrains-mono";
import "./styles/index.css";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";

const rootElement = document.getElementById("root");
if (!rootElement) {
  throw new Error("index.html is missing the root element");
}

// Critical: the ternary is replaced at build time. Without the mock flag the import is
// dropped, so MSW never reaches a normal bundle (SCREENS.md 2.3).
const loadMocks = import.meta.env.VITE_API_MOCK === "true" ? () => import("./mocks/browser") : null;

const start = async (): Promise<void> => {
  if (loadMocks) {
    try {
      const { startMockWorker } = await loadMocks();
      await startMockWorker();
    } catch (error) {
      console.error("The mock API did not start, so requests go to the network.", error);
    }
  }
  createRoot(rootElement).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
};

void start();
