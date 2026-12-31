import { expect, it } from "vitest";

import { defineContentType } from "./define";
import { field } from "./fields";
import { contentPresets, isContentPreset } from "./presets";
import { checkContentContract, checkContentLifecycle } from "./test-kit";

it("keeps an explicit list of presets", () => {
  expect(Object.keys(contentPresets)).toHaveLength(9);
  expect(isContentPreset("constructor")).toBe(false);
  expect(isContentPreset("ticket")).toBe(true);
});
it("checks input and prevents accidentally exposing private fields", () => {
  const record = defineContentType({
    id: "tutorial.story",
    tableName: "tutorial_story",
    fields: { title: field.text({ required: true, maxLength: 80 }) },
    admin: { titleField: "title" },
  });
  expect(
    checkContentContract(record, {
      publicFields: [],
      create: { title: "Example" },
      invalid: [{}],
    }),
  ).toEqual([]);
  expect(
    checkContentContract(record, {
      publicFields: ["title"],
      invalid: [{ title: "Text" }],
    }),
  ).toHaveLength(2);
});

it("cleans up the draft when the transport fails", async () => {
  const deleted: number[] = [];
  await expect(
    checkContentLifecycle<number>({
      createDraft: async () => await Promise.resolve(7),
      deleteRecord: async id => {
        deleted.push(id);
        await Promise.resolve();
      },
      publish: async () => await Promise.reject(new Error("offline")),
      readAsGuest: async () => await Promise.resolve(false),
      readAsStaff: async () => await Promise.resolve(true),
      tryUnauthorizedEdit: async () => await Promise.resolve("denied" as const),
      unpublish: async () => await Promise.resolve(),
    }),
  ).rejects.toThrow("offline");
  expect(deleted).toEqual([7]);
});
