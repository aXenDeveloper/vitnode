import type { Context } from "hono";

import { expect, it, vi } from "vitest";

import { testAdvancedLocalizedContentType } from "@/tests/content-fixtures";
import { createMemoryDb } from "@/tests/memory-db";

import { ContentVersionConflict } from "../errors";
import { assertContentPermutation } from "./collection-api";
import { createContentModel } from "./model";

it("allows only exact permutations, including ids outside safe integer range", () => {
  const a = "9007199254740992";
  const b = "9007199254740993";
  const check = (current: (number | string)[], next: (number | string)[]) =>
    assertContentPermutation({
      current,
      next,
      contentTypeId: "docs",
      field: "links",
      noun: "target",
    });
  check([a, b, 1], ["1", b, a]);
  expect(() => check([a, b], [a, a])).toThrow("Reorder");
  expect(() => check([a, b], [b])).toThrow("Reorder");
  expect(() => check([a, b], [a, "2"])).toThrow("Reorder");
  expect(() => check([1, "1"], [1, 2])).toThrow("Reorder");
});

it("reads the locked parent once for collection changes and still checks editorial versions", async () => {
  const model = createContentModel(testAdvancedLocalizedContentType);
  const faq = model.advancedTables.repeatables.faq;
  const { db, rows } = createMemoryDb([
    [model.table, [{ id: 1, featured: false, version: 2 }]],
    [
      faq,
      [1, 2].map(id => ({
        id,
        itemId: 1,
        position: id - 1,
        question: "Why?",
        answer: "Before",
      })),
    ],
  ]);
  const c = { get: () => db } as unknown as Context;
  const tx = db as unknown as Context["var"]["db"];
  const read = vi.spyOn(db, "select");
  const plain = model.service(c);
  await plain.update(1, { featured: false }, { tx });
  expect(read).toHaveBeenCalledTimes(1);
  read.mockClear();
  await plain.repeatable.faq.reorder(1, [1, 2], { tx });
  expect(read).toHaveBeenCalledTimes(3);
  read.mockClear();
  const editorial = model.editorialService?.(c, { pluginId: "test" });
  if (!editorial) throw new Error("Missing editorial service");
  const options = {
    actor: { type: "staff", userId: 1 },
    expectedVersion: 1,
    tx,
  } as const;
  await expect(
    editorial.repeatable.faq.reorder(1, [1, 2], options),
  ).resolves.toMatchObject({ changed: false, version: 2 });
  expect(read).toHaveBeenCalledTimes(3);
  await expect(
    editorial.repeatable.faq.reorder(1, [2, 1], options),
  ).rejects.toBeInstanceOf(ContentVersionConflict);
  expect(rows(faq).map(row => row.position)).toEqual([0, 1]);
});
