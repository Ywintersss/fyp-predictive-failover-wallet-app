import { fireEvent, render, screen } from "@testing-library/react";
import { expect, test } from "vitest";
import { SCENARIO_STORAGE_KEY } from "../mocks/scenarios";
import { DevToolbar } from "./DevToolbar";

test("lists the eight scenarios and starts from the saved one", () => {
  window.sessionStorage.setItem(SCENARIO_STORAGE_KEY, "replica-lag");
  render(<DevToolbar />);
  const select = screen.getByLabelText("Mock scenario");
  expect(select).toHaveValue("replica-lag");
  expect(screen.getAllByRole("option")).toHaveLength(8);
  expect(screen.getByText("Reads return data from before the latest write.")).toBeInTheDocument();
});

test("a new choice is saved in sessionStorage and described", () => {
  render(<DevToolbar />);
  fireEvent.change(screen.getByLabelText("Mock scenario"), { target: { value: "timeout" } });
  expect(window.sessionStorage.getItem(SCENARIO_STORAGE_KEY)).toBe("timeout");
  expect(screen.getByText("Requests never answer, so the 5 second timeout fires.")).toBeInTheDocument();
});
