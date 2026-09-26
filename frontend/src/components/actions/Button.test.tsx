import { fireEvent, render, screen } from "@testing-library/react";
import { Plus } from "lucide-react";
import { expect, test, vi } from "vitest";
import { Button } from "./Button";
import { IconButton } from "./IconButton";

test("loading keeps the label, sets aria-busy and ignores clicks", () => {
  const onClick = vi.fn();
  render(<Button loading onClick={onClick}>Send RM 250.00</Button>);
  const button = screen.getByRole("button", { name: /Send RM 250.00/ });
  expect(button).toHaveAttribute("aria-busy", "true");
  fireEvent.click(button);
  expect(onClick).not.toHaveBeenCalled();
});

test("disabled with a reason shows the reason and links it", () => {
  render(<Button disabled disabledReason="An experiment run is in progress.">Send</Button>);
  const button = screen.getByRole("button", { name: "Send" });
  expect(button).toBeDisabled();
  expect(button).toHaveAccessibleDescription("An experiment run is in progress.");
});

test("defaults to type=button so it never submits a form by accident", () => {
  render(<Button>Review</Button>);
  expect(screen.getByRole("button", { name: "Review" })).toHaveAttribute("type", "button");
});

test("icon buttons require a label", () => {
  render(<IconButton label="Add" icon={Plus} />);
  expect(screen.getByRole("button", { name: "Add" })).toBeInTheDocument();
});
