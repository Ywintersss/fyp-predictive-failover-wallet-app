import { act, renderHook } from "@testing-library/react";
import { expect, test } from "vitest";
import { DEMO_KEY_STORAGE, forgetDemoKey, readDemoKey, saveDemoKey, useDemoKey } from "./keyStore";

test("the key is kept in sessionStorage under vl-demo-key, never in localStorage", () => {
  saveDemoKey("abc");
  expect(window.sessionStorage.getItem(DEMO_KEY_STORAGE)).toBe("abc");
  expect(DEMO_KEY_STORAGE).toBe("vl-demo-key");
  expect(window.localStorage.length).toBe(0);
  expect(readDemoKey()).toBe("abc");
});

test("forgetting the key removes it and every reader sees the change", () => {
  saveDemoKey("abc");
  const { result } = renderHook(() => useDemoKey());
  expect(result.current).toBe("abc");
  act(() => forgetDemoKey());
  expect(result.current).toBeNull();
  expect(window.sessionStorage.getItem(DEMO_KEY_STORAGE)).toBeNull();
});

test("an empty stored value reads as no key", () => {
  window.sessionStorage.setItem(DEMO_KEY_STORAGE, "");
  expect(readDemoKey()).toBeNull();
});
