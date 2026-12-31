import { expect, it } from "vitest";

import { defineContentType } from "../define";
import { field } from "../fields";
import { inspectModel } from "./inspect-model";
import { createContentModel } from "./model";

it("describes declared fields without exposing stored content", () => {
  const definition = defineContentType({
    id: "tutorial.story",
    tableName: "tutorial_story",
    fields: {
      title: field.text({ required: true, maxLength: 80 }),
      note: field.text({ maxLength: 100, nullable: true }),
    },
    admin: { titleField: "title" },
  });
  const result = inspectModel({
    model: createContentModel(definition),
    pluginId: "tutorial",
  });
  expect(result.table).toBe("tutorial_story");
  expect(result.fields).toContainEqual({
    name: "note",
    kind: "text",
    exposed: false,
  });
  expect(result.fields.every(field => !field.exposed)).toBe(true);
});
