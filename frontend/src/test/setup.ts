import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";
import { afterAll, afterEach, beforeAll } from "vitest";
import { resetRequestLog, server } from "./server";

// An unexpected request fails the test: nothing may reach the network, and the read-freeze
// tests depend on knowing every request.
beforeAll(() => server.listen({ onUnhandledRequest: "error" }));
afterEach(() => {
  cleanup();
  server.resetHandlers();
  resetRequestLog();
  if (typeof window !== "undefined") {
    window.localStorage.clear();
    window.sessionStorage.clear();
  }
});
afterAll(() => server.close());

// Test-only stand-ins for browser APIs jsdom 30 does not implement (CC-031).
if (typeof window !== "undefined") {
  if (typeof window.matchMedia !== "function") {
    window.matchMedia = (query: string): MediaQueryList => ({
      matches: false,
      media: query,
      onchange: null,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
      addListener: () => undefined,
      removeListener: () => undefined,
      dispatchEvent: () => false,
    });
  }
  const dialogProto = window.HTMLDialogElement.prototype;
  if (typeof dialogProto.showModal !== "function") {
    dialogProto.showModal = function showModal(this: HTMLDialogElement) {
      this.setAttribute("open", "");
    };
    dialogProto.close = function close(this: HTMLDialogElement, returnValue?: string) {
      if (returnValue !== undefined) this.returnValue = returnValue;
      this.removeAttribute("open");
      // Browsers queue the close event as a task, so dispatch it later, like they do.
      setTimeout(() => this.dispatchEvent(new Event("close")), 0);
    };
  }

  // jsdom 30 hides [popover] with display: none but cannot open it: no showPopover, no
  // popovertarget invokers. This stand-in opens it through an attribute and a style rule.
  const elementProto = window.HTMLElement.prototype;
  if (typeof elementProto.showPopover !== "function") {
    const OPEN = "data-test-popover-open";
    const style = document.createElement("style");
    style.textContent = `[popover][${OPEN}] { display: block !important; }`;
    document.head.appendChild(style);
    const setOpen = (element: HTMLElement, open: boolean) => {
      if (element.hasAttribute(OPEN) === open) return;
      element.toggleAttribute(OPEN, open);
      const event = Object.assign(new Event("toggle"), { oldState: open ? "closed" : "open", newState: open ? "open" : "closed" });
      element.dispatchEvent(event);
    };
    elementProto.showPopover = function showPopover(this: HTMLElement) {
      setOpen(this, true);
    };
    elementProto.hidePopover = function hidePopover(this: HTMLElement) {
      setOpen(this, false);
    };
    elementProto.togglePopover = function togglePopover(this: HTMLElement, force?: boolean) {
      const open = force ?? !this.hasAttribute(OPEN);
      setOpen(this, open);
      return open;
    };
    document.addEventListener("click", (event) => {
      const invoker = event.target instanceof Element ? event.target.closest("[popovertarget]") : null;
      const targetId = invoker?.getAttribute("popovertarget");
      const target = targetId ? document.getElementById(targetId) : null;
      if (target) target.togglePopover();
    });
  }
}
