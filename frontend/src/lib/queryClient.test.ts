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

test("read hooks see failures and successes with the query meta", async () => {
  const seen: string[] = [];
  const client = createQueryClient({
    onReadError: (_error, meta) => seen.push(`error:${String(meta?.tag)}`),
    onReadSuccess: (meta) => seen.push(`ok:${String(meta?.tag)}`),
  });
  await client.fetchQuery({ queryKey: ["a"], queryFn: async () => 1, meta: { tag: "a" } });
  await expect(client.fetchQuery({ queryKey: ["b"], queryFn: async () => Promise.reject(new Error("x")), meta: { tag: "b" } })).rejects.toThrow("x");
  expect(seen).toEqual(["ok:a", "error:b"]);
});

test("reads do not refetch when the browser comes back online (CC-040)", () => {
  expect(createQueryClient().getDefaultOptions().queries?.refetchOnReconnect).toBe(false);
});
