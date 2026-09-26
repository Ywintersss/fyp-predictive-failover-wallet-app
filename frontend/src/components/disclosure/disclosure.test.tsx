import { fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { expect, test, vi } from "vitest";
import { Button } from "../actions/Button";
import { Dialog } from "./Dialog";
import { DropdownMenu } from "./DropdownMenu";
import { Tabs } from "./Tabs";
import { Tooltip } from "./Tooltip";

const TabsHarness = () => {
  const [value, setValue] = useState("all");
  return (
    <Tabs
      label="Activity filter"
      value={value}
      onChange={setValue}
      items={[
        { id: "all", label: "All", panel: <p>All rows</p> },
        { id: "in", label: "Money in", panel: <p>In rows</p> },
        { id: "out", label: "Money out", panel: <p>Out rows</p> },
      ]}
    />
  );
};

test("Tabs: one tab stop, arrow keys move and wrap, Home and End jump", () => {
  render(<TabsHarness />);
  const tabs = screen.getAllByRole("tab");
  expect(tabs.map((tab) => tab.tabIndex)).toEqual([0, -1, -1]);
  const tablist = screen.getByRole("tablist", { name: "Activity filter" });
  fireEvent.keyDown(tablist, { key: "ArrowRight" });
  expect(screen.getByRole("tab", { name: "Money in" })).toHaveAttribute("aria-selected", "true");
  expect(screen.getByRole("tabpanel")).toHaveTextContent("In rows");
  fireEvent.keyDown(tablist, { key: "ArrowLeft" });
  fireEvent.keyDown(tablist, { key: "ArrowLeft" });
  expect(screen.getByRole("tab", { name: "Money out" })).toHaveAttribute("aria-selected", "true");
  expect(screen.getByRole("tab", { name: "Money out" })).toHaveFocus();
  fireEvent.keyDown(tablist, { key: "Home" });
  expect(screen.getByRole("tab", { name: "All" })).toHaveAttribute("aria-selected", "true");
  fireEvent.keyDown(tablist, { key: "End" });
  expect(screen.getByRole("tab", { name: "Money out" })).toHaveAttribute("aria-selected", "true");
});

const DialogHarness = ({ onClose }: { onClose: () => void }) => {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button onClick={() => setOpen(true)}>Review</Button>
      <Dialog
        open={open}
        title="Review transfer"
        onClose={() => {
          setOpen(false);
          onClose();
        }}
        footer={<Button onClick={() => setOpen(false)}>Back</Button>}
      >
        <p>From Aina to Ben</p>
      </Dialog>
    </>
  );
};

test("Dialog opens modally, closes, and returns focus to the trigger", () => {
  const onClose = vi.fn();
  render(<DialogHarness onClose={onClose} />);
  const trigger = screen.getByRole("button", { name: "Review" });
  trigger.focus();
  fireEvent.click(trigger);
  const dialog = screen.getByRole("dialog", { name: "Review transfer" });
  expect(dialog).toHaveAttribute("open");
  fireEvent.click(screen.getByRole("button", { name: "Back" }));
  expect(dialog).not.toHaveAttribute("open");
  expect(onClose).toHaveBeenCalled();
  expect(trigger).toHaveFocus();
});

test("DropdownMenu uses the popover attribute with the button as invoker", () => {
  const onSelect = vi.fn();
  render(<DropdownMenu label="More" items={[{ label: "Export CSV", onSelect }]} />);
  const trigger = screen.getByRole("button", { name: "More" });
  const menuId = trigger.getAttribute("popovertarget");
  expect(menuId).toBeTruthy();
  expect(document.getElementById(menuId ?? "")).toHaveAttribute("popover");
  fireEvent.click(screen.getByRole("button", { name: "Export CSV", hidden: true }));
  expect(onSelect).toHaveBeenCalled();
});

test("Tooltip describes its trigger and is supplementary", () => {
  render(
    <Tooltip content="Shown in UTC: 26 Sept 2026, 07:00">
      <button type="button">7:00 pm</button>
    </Tooltip>,
  );
  expect(screen.getByRole("button", { name: "7:00 pm" })).toHaveAccessibleDescription("Shown in UTC: 26 Sept 2026, 07:00");
});
