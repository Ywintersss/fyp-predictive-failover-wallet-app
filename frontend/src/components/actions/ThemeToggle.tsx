import { Monitor, Moon, Sun } from "lucide-react";
import { useId } from "react";
import { useTheme, type ThemeChoice } from "../../lib/theme";
import { SegmentedControl, type SegmentOption } from "../forms/SegmentedControl";

const OPTIONS: ReadonlyArray<SegmentOption<ThemeChoice>> = [
  { value: "system", label: "System", icon: Monitor },
  { value: "light", label: "Light", icon: Sun },
  { value: "dark", label: "Dark", icon: Moon },
];

/** System, Light, Dark (DESIGN.md 10.1 and 11). */
export const ThemeToggle = () => {
  const { choice, setChoice } = useTheme();
  // A unique name per instance: radios sharing a name form one group across the page.
  const name = useId();
  return <SegmentedControl legend="Theme" name={name} options={OPTIONS} value={choice} onChange={setChoice} />;
};
