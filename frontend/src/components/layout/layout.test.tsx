import { render, screen } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { AppShell } from "./AppShell";
import { PageHeader } from "./PageHeader";
import { Pagination } from "./Pagination";

test("AppShell places header, banners and main in order", () => {
  render(
    <AppShell
      brand={<a href="/">Wallet</a>}
      nav={<a href="/activity">Activity</a>}
      accountPicker={<span>Picker</span>}
      notifications={<span>Bell</span>}
      themeToggle={<span>Theme</span>}
      banners={<p>Run lock</p>}
    >
      <p>Content</p>
    </AppShell>,
  );
  const header = screen.getByRole("banner");
  const main = screen.getByRole("main");
  expect(header.compareDocumentPosition(screen.getByText("Run lock")) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(screen.getByText("Run lock").compareDocumentPosition(main) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(screen.getAllByRole("navigation", { name: "Main" }).length).toBeGreaterThanOrEqual(1);
});

test("PageHeader renders one h1 with an optional description", () => {
  render(<PageHeader title="Activity" description="Browse, search and export history." />);
  expect(screen.getByRole("heading", { level: 1, name: "Activity" })).toBeInTheDocument();
});

test("Pagination has Previous and Next only, and disables the ends", () => {
  render(<Pagination hasPrevious={false} hasNext onPrevious={vi.fn()} onNext={vi.fn()} />);
  expect(screen.getByRole("button", { name: "Previous" })).toBeDisabled();
  expect(screen.getByRole("button", { name: "Next" })).toBeEnabled();
});

test("Pagination with a disabled reason disables both buttons and says why once (CC-066)", () => {
  render(<Pagination hasPrevious hasNext onPrevious={vi.fn()} onNext={vi.fn()} disabledReason="Paused while an experiment run is in progress." />);
  expect(screen.getByRole("button", { name: "Previous" })).toBeDisabled();
  expect(screen.getByRole("button", { name: "Next" })).toBeDisabled();
  expect(screen.getAllByText("Paused while an experiment run is in progress.")).toHaveLength(1);
});
