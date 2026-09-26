import { Monitor, Moon, Sun } from "lucide-react";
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
  return <SegmentedControl legend="Theme" name="vl-theme" options={OPTIONS} value={choice} onChange={setChoice} />;
};
