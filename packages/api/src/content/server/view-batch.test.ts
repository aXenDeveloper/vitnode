import { expect, it } from "vitest";

import { createViewBatcher } from "./view-batch";

it("combines only overlapping writes for one record and returns each count", async () => {
  const batch = createViewBatcher();
  const writes: number[] = [];
  let total = 10;
  const write = async (delta: number) => {
    writes.push(delta);
    total += delta;
    return await Promise.resolve(total);
  };
  const views = Array.from({ length: 100 }, async () => batch("post", write));
  const other = batch("topic", async delta => Promise.resolve(delta));
  expect(await other).toBe(1);
  expect(await Promise.all(views)).toEqual(
    Array.from({ length: 100 }, (_, i) => 11 + i),
  );
  expect(writes).toEqual([1, 99]);
  expect(await batch("post", write)).toBe(111);
});

it("reports a failed write only to its own batch and allows the next write", async () => {
  const batch = createViewBatcher();
  const failed = batch("post", async () =>
    Promise.reject(new Error("offline")),
  );
  const fresh = batch("post", async delta => Promise.resolve(delta));
  await expect(failed).rejects.toThrow("offline");
  expect(await fresh).toBe(1);
});
