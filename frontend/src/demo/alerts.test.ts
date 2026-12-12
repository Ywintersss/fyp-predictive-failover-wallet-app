import { describe, expect, test } from "vitest";
import { alertFor, NO_ANSWER } from "./alerts";

const envelope = (code: string, message = "server says why") => ({ error: { code, message, retryable: false, request_id: "r-1" } });
const response = (status: number, body: unknown) => ({ kind: "response" as const, status, body });

describe("alertFor (SCREENS 4.10 alert table)", () => {
  test.each([
    [409, "DEMO_BUSY", "warning", "Another run is in progress. Wait for it to finish.", null],
    [409, "DEMO_WRONG_PHASE", "warning", "The fault can't be injected now.", "server says why"],
    [409, "DEMO_NOT_RUNNING", "warning", "There is no run to abort.", null],
    [503, "DEMO_BLOCKED", "danger", "The cluster needs manual recovery before the next run.", "server says why"],
    [401, "DEMO_BAD_KEY", "danger", "Key not accepted. Check it and try again.", null],
    [429, "DEMO_RATE_LIMITED", "warning", "Too many wrong keys. Controls unlock in a minute.", null],
  ])("%i %s", (status, code, variant, title, detail) => {
    expect(alertFor(response(status, envelope(code)))).toEqual({ variant, title, detail });
  });

  test("X8's 409 DEMO_WRONG_PHASE is the closed-window warning with the server's message (SCREENS 4.10.x item 3)", () => {
    expect(alertFor(response(409, envelope("DEMO_WRONG_PHASE", "A decision was already sent.")), "decision")).toEqual({
      variant: "warning",
      title: "The decision window has closed.",
      detail: "A decision was already sent.",
    });
  });

  test.each([
    [401, "DEMO_BAD_KEY", "Key not accepted. Check it and try again."],
    [429, "DEMO_RATE_LIMITED", "Too many wrong keys. Controls unlock in a minute."],
  ])("X8's %i %s is as on the other keyed routes", (status, code, title) => {
    expect(alertFor(response(status, envelope(code)), "decision")).toMatchObject({ title });
  });

  test("X8's 422 is the no-answer alert, as on the other keyed routes", () => {
    expect(alertFor(response(422, envelope("VALIDATION_ERROR")), "decision")).toEqual(NO_ANSWER);
  });

  test("a 422 VALIDATION_ERROR is the no-answer alert", () => {
    expect(alertFor(response(422, envelope("VALIDATION_ERROR")))).toEqual(NO_ANSWER);
  });

  test("a known code with an unexpected status is the no-answer alert", () => {
    expect(alertFor(response(500, envelope("DEMO_BUSY")))).toEqual(NO_ANSWER);
  });

  test("an HTML challenge page is the no-answer alert", () => {
    expect(alertFor(response(403, "<html>challenge</html>"))).toEqual(NO_ANSWER);
  });

  test("a timeout and a network error are the no-answer alert", () => {
    expect(alertFor({ kind: "thrown", error: new DOMException("t", "TimeoutError") })).toEqual(NO_ANSWER);
    expect(alertFor({ kind: "thrown", error: new TypeError("Failed to fetch") })).toEqual(NO_ANSWER);
  });

  test("the no-answer alert reads as SCREENS 4.10 says", () => {
    expect(NO_ANSWER).toEqual({ variant: "warning", title: "No answer from the control API. Check the phase list before pressing again.", detail: null });
  });
});
