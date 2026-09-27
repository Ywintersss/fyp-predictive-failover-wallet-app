import { setupWorker } from "msw/browser";
import { createMockDb } from "./db";
import { createHandlers } from "./handlers";

/** Starts MSW in the browser. Loaded only when VITE_API_MOCK is "true" (see main.tsx). */
export const startMockWorker = async (): Promise<void> => {
  const worker = setupWorker(...createHandlers(createMockDb()));
  await worker.start({ onUnhandledRequest: "bypass", serviceWorker: { url: "/mockServiceWorker.js" } });
};
