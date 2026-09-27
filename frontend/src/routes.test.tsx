import { render, screen } from "@testing-library/react";
import { createMemoryRouter } from "react-router";
import { RouterProvider } from "react-router/dom";
import { expect, test } from "vitest";
import { ToastProvider } from "./components/feedback/Toast";
import { routes } from "./routes";
import { renderApp } from "./test/renderApp";

test("the home route renders inside the shell", async () => {
  renderApp();
  expect(await screen.findByRole("heading", { level: 1, name: "Home" })).toBeInTheDocument();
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
