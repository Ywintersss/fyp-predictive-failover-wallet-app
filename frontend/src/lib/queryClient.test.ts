import { expect, test } from "vitest";
import { createQueryClient } from "./queryClient";

test("queries and mutations never retry and do not refetch on focus", () => {
  const defaults = createQueryClient().getDefaultOptions();
  expect(defaults.queries?.retry).toBe(false);
  expect(defaults.queries?.refetchOnWindowFocus).toBe(false);
  expect(defaults.mutations?.retry).toBe(false);
});

test("a failing query runs exactly once", async () => {
  let calls = 0;
  const client = createQueryClient();
  await expect(
    client.fetchQuery({
      queryKey: ["boom"],
      queryFn: async () => {
        calls += 1;
        throw new Error("down");
      },
    }),
  ).rejects.toThrow("down");
  expect(calls).toBe(1);
});
