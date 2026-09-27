import { useId, useState } from "react";
import { Select } from "../components/forms/Select";
import { isScenario, readScenario, saveScenario, SCENARIO_DESCRIPTIONS, SCENARIOS, type Scenario } from "../mocks/scenarios";

/**
 * Mock scenario switcher (SCREENS.md 2.3). Shown only when the mock API is on. The handlers
 * read the saved scenario on every request, so a switch applies without a reload.
 */
export const DevToolbar = () => {
  const [scenario, setScenario] = useState<Scenario>(readScenario);
  const selectId = useId();
  const onChange = (value: string) => {
    if (!isScenario(value)) {
      console.warn(`DevToolbar: ignoring unknown scenario "${value}"`);
      return;
    }
    setScenario(value);
    saveScenario(value);
  };
  return (
    <aside aria-label="Developer tools" className="border-t border-border bg-muted">
      <div className="mx-auto flex max-w-table flex-wrap items-center gap-sm px-md py-sm">
        <label htmlFor={selectId} className="text-label-md text-fg">
          Mock scenario
        </label>
        <Select id={selectId} value={scenario} onChange={(event) => onChange(event.target.value)}>
          {SCENARIOS.map((name) => (
            <option key={name} value={name}>
              {name}
            </option>
          ))}
        </Select>
        <p className="text-body-sm text-fg-muted">{SCENARIO_DESCRIPTIONS[scenario]}</p>
      </div>
    </aside>
  );
};
