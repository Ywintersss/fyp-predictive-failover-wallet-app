// @vitest-environment node
import { readFileSync } from "node:fs";
import { expect, test } from "vitest";

const main = readFileSync(new URL("./main.tsx", import.meta.url), "utf8");
const tokens = readFileSync(new URL("./styles/tokens.css", import.meta.url), "utf8");

test("both variable fonts are imported from @fontsource-variable, not a CDN", () => {
  expect(main).toContain('import "@fontsource-variable/plus-jakarta-sans";');
  expect(main).toContain('import "@fontsource-variable/jetbrains-mono";');
  expect(main).not.toMatch(/fonts\.googleapis|fonts\.gstatic/);
});

test("token font families match the fontsource family names", () => {
  expect(tokens).toContain('"Plus Jakarta Sans Variable"');
  expect(tokens).toContain('"JetBrains Mono Variable"');
});
