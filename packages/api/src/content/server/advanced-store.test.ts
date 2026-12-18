import type { Context } from "hono";

import { expect, it, vi } from "vitest";

import { testAdvancedLocalizedContentType } from "@/tests/content-fixtures";
import { createMemoryDb } from "@/tests/memory-db";

import { prepareCollectionWrite } from "./advanced-store";
import { createContentModel } from "./model";

it("reuses the locked collection and only writes the changed child", async () => {
  const model = createContentModel(testAdvancedLocalizedContentType);
  const table = model.advancedTables.repeatables.faq;
  const faq = [1, 2, 3].map(id => ({ id, question: "Why?", answer: "Before" }));
  const { db, rows } = createMemoryDb([
    [table, faq.map((row, position) => ({ ...row, itemId: 10, position }))],
  ]);
  const read = vi.spyOn(db, "select");
  const write = vi.spyOn(db, "update");
  faq[1].answer = "After";
  const plan = await prepareCollectionWrite(
    model.advanced,
    db as unknown as Context["var"]["db"],
    10,
    { faq },
  );
  expect(plan.fields).toEqual(["faq"]);
  await plan.apply();
  expect(read).toHaveBeenCalledTimes(1);
  expect(write).toHaveBeenCalledTimes(1);
  expect(rows(table)).toMatchObject(faq);
});
