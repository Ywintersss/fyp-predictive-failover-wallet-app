import type { SelectHTMLAttributes } from "react";
import { middleTruncate } from "../../lib/ids";
import { Select } from "./Select";

export type AccountOption = { id: string; ownerName: string };

export type AccountPickerProps = Omit<SelectHTMLAttributes<HTMLSelectElement>, "value" | "onChange"> & {
  accounts: AccountOption[];
  value: string;
  onChange: (id: string) => void;
  placeholder?: string;
};

/** Native select; each option shows the owner name and a shortened ID (DESIGN.md 10.2). */
export const AccountPicker = ({ accounts, value, onChange, placeholder = "Choose an account", ...rest }: AccountPickerProps) => (
  <Select {...rest} value={value} onChange={(event) => onChange(event.target.value)}>
    <option value="" disabled>
      {placeholder}
    </option>
    {accounts.map((account) => (
      <option key={account.id} value={account.id}>
        {`${account.ownerName} (${middleTruncate(account.id)})`}
      </option>
    ))}
  </Select>
);
