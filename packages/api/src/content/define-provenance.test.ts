import { describe, expect, it } from "vitest";

import { archiveTopicContentType } from "@/tests/content-provenance";

import { defineContentType } from "./define";
import { field } from "./fields";
import { validateContentTypes } from "./registry";

const define = (fields: object) =>
  defineContentType({
    id: "test.provenance",
    tableName: "test_provenance",
    fields: fields as { title: ReturnType<typeof field.text> },
  });

const author = field.user({ historicalAttribution: true });

describe("the provenance options", () => {
  it("generate nothing until a field opts in", () => {
    const definition = define({
      author: field.user({ historicalAttribution: false }),
      authorAttribution: field.text({ nullable: true }),
      body: field.richText({ nullable: true }),
    });

    expect(definition.provenance).toEqual({
      attributions: null,
      fileBindings: null,
    });
  });

  it.each([
    [
      "several people",
      {
        author: field.user({ historicalAttribution: true, multiple: true }),
      },
      /multiple: true/,
    ],
    [
      "a required author",
      {
        author: field.user({ historicalAttribution: true, required: true }),
      },
      /optional and nullable/,
    ],
    [
      "a field that isn't a user",
      {
        author: {
          ...field.text({ nullable: true }),
          historicalAttribution: true,
        },
      },
      /field\.user\(\)/,
    ],
    [
      "a field that isn't rich text",
      {
        body: {
          ...field.textarea({ nullable: true }),
          attachmentBindings: true,
        },
      },
      /field\.richText\(\)/,
    ],
    [
      "a field that takes the result's name",
      { author, authorAttribution: field.text({ nullable: true }) },
      /reserves "authorAttribution"/,
    ],
    [
      "a field whose table takes the generated name",
      { attributions: field.file({ maxBytes: 5, multiple: true }), author },
      /test_provenance_attributions/,
    ],
  ])("refuse %s", (_label, fields, message) => {
    expect(() => define(fields)).toThrow(message);
  });

  it("claim their tables across content types", () => {
    const other = defineContentType({
      id: "test.other",
      tableName: "test_provenance_attributions",
      fields: { title: field.text({ required: true }) },
    });

    expect(() =>
      validateContentTypes([
        { definition: define({ author }), pluginId: "@vitnode/a" },
        { definition: other, pluginId: "@vitnode/b" },
      ]),
    ).toThrow(/claimed by both/);
  });

  it.each([
    { authorAttribution: { name: "Kasia", type: "guest" } },
    { historicalAttribution: { type: "guest" } },
    { fileBindings: [1] },
  ])("no payload can carry %j", extra => {
    const { create, publicWrite, update } = archiveTopicContentType.schemas;

    for (const schema of [create, publicWrite.create]) {
      expect(schema.safeParse({ board: 1, title: "Archived" }).success).toBe(
        true,
      );
      expect(
        schema.safeParse({ board: 1, title: "Archived", ...extra }).success,
      ).toBe(false);
    }
    for (const schema of [update, publicWrite.update]) {
      expect(schema.safeParse({ title: "Archived" }).success).toBe(true);
      expect(schema.safeParse({ title: "Archived", ...extra }).success).toBe(
        false,
      );
    }
  });
});
