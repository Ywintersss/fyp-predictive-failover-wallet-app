import { fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { expect, test, vi } from "vitest";
import { AccountPicker } from "./AccountPicker";
import { AmountInput } from "./AmountInput";
import { Field } from "./Field";
import { SegmentedControl } from "./SegmentedControl";
import { Switch } from "./Switch";
import { TextInput } from "./TextInput";

test("Field links helper text, then swaps it for the error", () => {
  const { rerender } = render(
    <Field label="Reference" helper="Optional, up to 140 characters.">
      {(control) => <TextInput {...control} />}
    </Field>,
  );
  const input = screen.getByLabelText("Reference");
  expect(input).toHaveAccessibleDescription("Optional, up to 140 characters.");
  expect(input).not.toHaveAttribute("aria-invalid");
  rerender(
    <Field label="Reference" helper="Optional, up to 140 characters." error="Use at most 140 characters.">
      {(control) => <TextInput {...control} />}
    </Field>,
  );
  expect(input).toHaveAttribute("aria-invalid", "true");
  expect(input).toHaveAccessibleDescription("Use at most 140 characters.");
});

const AmountHarness = ({ onChange }: { onChange: (value: string) => void }) => {
  const [value, setValue] = useState("");
  return (
    <Field label="Amount" helper="Max RM 10,000.00 per top-up">
      {(control) => (
        <AmountInput
          {...control}
          value={value}
          onValueChange={(next) => {
            setValue(next);
            onChange(next);
          }}
        />
      )}
    </Field>
  );
};

test("AmountInput is a decimal text field that formats on blur and stays a string", () => {
  const onChange = vi.fn();
  render(<AmountHarness onChange={onChange} />);
  const input = screen.getByLabelText("Amount");
  expect(input).toHaveAttribute("type", "text");
  expect(input).toHaveAttribute("inputmode", "decimal");
  fireEvent.change(input, { target: { value: "250.5" } });
  fireEvent.blur(input);
  expect(input).toHaveValue("250.50");
  expect(onChange).toHaveBeenLastCalledWith("250.50");
  fireEvent.change(input, { target: { value: "abc" } });
  fireEvent.blur(input);
  expect(input).toHaveValue("abc");
});

test("AccountPicker shows the owner name and a shortened ID", () => {
  render(
    <Field label="Recipient">
      {(control) => (
        <AccountPicker
          {...control}
          accounts={[{ id: "3f2a9c1e-0b6f-4a5b-9d51-3a2d7f6e81be", ownerName: "Aina" }]}
          value=""
          onChange={() => undefined}
        />
      )}
    </Field>,
  );
  expect(screen.getByRole("option", { name: "Aina (3f2a9c…81be)" })).toBeInTheDocument();
});

test("Switch is a checkbox with role switch", () => {
  render(<Switch label="Show debug detail" />);
  expect(screen.getByRole("switch", { name: "Show debug detail" })).toHaveAttribute("type", "checkbox");
});

test("SegmentedControl is a native radio group", () => {
  const onChange = vi.fn();
  render(
    <SegmentedControl
      legend="Theme"
      name="theme"
      value="system"
      onChange={onChange}
      options={[
        { value: "system", label: "System" },
        { value: "dark", label: "Dark" },
      ]}
    />,
  );
  expect(screen.getByRole("group", { name: "Theme" })).toBeInTheDocument();
  expect(screen.getByRole("radio", { name: "System" })).toBeChecked();
  fireEvent.click(screen.getByRole("radio", { name: "Dark" }));
  expect(onChange).toHaveBeenCalledWith("dark");
});
