// @vitest-environment node
import { readFile } from "node:fs/promises";
import openapiTS, { astToString } from "openapi-typescript";
import { expect, expectTypeOf, test } from "vitest";
import type { components } from "./schema";

// The CLI writes a banner comment before the generated code; the Node API does not.
const stripBanner = (source: string): string => source.replace(/^\/\*\*[\s\S]*?\*\/\s*/, "").trim();

test("committed schema.d.ts matches contract/openapi.json", async () => {
  const generated = astToString(await openapiTS(new URL("../../../contract/openapi.json", import.meta.url)));
  const committed = await readFile(new URL("./schema.d.ts", import.meta.url), "utf8");
  expect(stripBanner(committed)).toBe(stripBanner(generated));
});

test("money fields are strings in the generated types", () => {
  expectTypeOf<components["schemas"]["Transfer"]["amount"]>().toEqualTypeOf<string>();
  expectTypeOf<components["schemas"]["TransferCreate"]["amount"]>().toEqualTypeOf<string>();
  expectTypeOf<components["schemas"]["Account"]["balance"]>().toEqualTypeOf<string>();
  expectTypeOf<components["schemas"]["Transaction"]["from_name"]>().toEqualTypeOf<string | null>();
  expectTypeOf<components["schemas"]["DirectionFilter"]>().toEqualTypeOf<"in" | "out">();
});
