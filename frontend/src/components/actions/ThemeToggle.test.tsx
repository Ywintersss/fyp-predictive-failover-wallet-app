import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, expect, test } from "vitest";
import { ThemeToggle } from "./ThemeToggle";

beforeEach(() => {
  window.localStorage.clear();
});

test("two toggles on one page stay in agreement", () => {
  render(
    <>
      <ThemeToggle />
      <ThemeToggle />
    </>,
  );
  const [firstDark, secondDark] = screen.getAllByRole("radio", { name: "Dark" });
  fireEvent.click(firstDark as HTMLElement);
  expect(firstDark).toBeChecked();
  expect(secondDark).toBeChecked();
  expect(document.documentElement.dataset.theme).toBe("dark");
  const lights = screen.getAllByRole("radio", { name: "Light" });
  fireEvent.click(lights[1] as HTMLElement);
  expect(lights[0]).toBeChecked();
  expect(firstDark).not.toBeChecked();
});

test("each toggle is its own radio group", () => {
  render(
    <>
      <ThemeToggle />
      <ThemeToggle />
    </>,
  );
  const names = new Set(screen.getAllByRole("radio").map((radio) => radio.getAttribute("name")));
  expect(names.size).toBe(2);
});
