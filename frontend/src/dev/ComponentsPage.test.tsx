import { render, screen } from "@testing-library/react";
import { expect, test } from "vitest";
import { ToastProvider } from "../components/feedback/Toast";
import ComponentsPage from "./ComponentsPage";

test("renders every DESIGN.md 10 group with a single h1", () => {
  render(
    <ToastProvider>
      <ComponentsPage />
    </ToastProvider>,
  );
  expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
  for (const group of ["Theme", "Actions", "Forms", "Data display", "Disclosure", "Feedback", "Layout", "Failover states"]) {
    expect(screen.getByRole("heading", { level: 2, name: group })).toBeInTheDocument();
  }
});
