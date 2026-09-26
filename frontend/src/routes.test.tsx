import { render, screen } from "@testing-library/react";
import { createMemoryRouter } from "react-router";
import { RouterProvider } from "react-router/dom";
import { expect, test } from "vitest";
import { ToastProvider } from "./components/feedback/Toast";
import { routes } from "./routes";

test("the home route renders the foundation page", () => {
  const router = createMemoryRouter(routes, { initialEntries: ["/"] });
  render(<RouterProvider router={router} />);
  expect(screen.getByRole("heading", { level: 1, name: "Wallet" })).toBeInTheDocument();
});

test("the dev component page is registered in dev builds", async () => {
  const router = createMemoryRouter(routes, { initialEntries: ["/dev/components"] });
  render(
    <ToastProvider>
      <RouterProvider router={router} />
    </ToastProvider>,
  );
  expect(await screen.findByRole("heading", { level: 1, name: "Component review" })).toBeInTheDocument();
});
