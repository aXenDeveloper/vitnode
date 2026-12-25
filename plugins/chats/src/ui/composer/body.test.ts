import type { RichTextNode } from "@vitnode/api/content/rich-text/document";

import { expect, it } from "vitest";

import { body } from "@/tests/browser";

import {
  bodyToText,
  textToBody,
  toEditableBody,
  trimBody,
  typedToBody,
} from "./body";

const paragraph = (...content: RichTextNode[]): RichTextNode => ({
  content,
  type: "paragraph",
});
const text = (value: string, ...marks: string[]): RichTextNode => ({
  ...(marks.length > 0 ? { marks: marks.map(type => ({ type })) } : {}),
  text: value,
  type: "text",
});
const doc = (...content: RichTextNode[]) => ({ content, type: "doc" as const });

it("reads a body as the text its limit counts", () => {
  const content = doc(
    paragraph(
      { attrs: { id: 2, label: "Dana", nameCode: "dana" }, type: "mention" },
      text(" and "),
      { type: "mentionAll" },
      { type: "hardBreak" },
      { attrs: { emoji: "🎉", name: "tada" }, type: "emoji" },
    ),
    {
      content: [
        { content: [paragraph(text("one"))], type: "listItem" },
        { content: [paragraph(text("two"))], type: "listItem" },
      ],
      type: "bulletList",
    },
  );

  expect(bodyToText(content)).toBe("@Dana and @all\n🎉\none\ntwo");
});

it.each<[string, RichTextNode[]]>([
  ["a **b** c", [text("a "), text("b", "bold"), text(" c")]],
  ["_a_, ~~b~~", [text("a", "italic"), text(", "), text("b", "strike")]],
  ["`**a**`", [text("**a**", "code")]],
  // Not formatting: a name, a sum and a mark nobody closed.
  ["snake_case_name", [text("snake_case_name")]],
  ["2 * 3 * 4", [text("2 * 3 * 4")]],
  ["**open", [text("**open")]],
])("formats %s the way the rich field would", (typed, expected) => {
  expect(typedToBody(typed)).toEqual(doc(paragraph(...expected)));
});

it("keeps the lines someone typed, and nothing for spaces alone", () => {
  expect(bodyToText(textToBody("a\nb"))).toBe("a\nb");
  expect(textToBody(" \n ")).toBeNull();
  expect(typedToBody(" \n ")).toBeNull();
});

it("sends no empty lines around a message, but keeps those inside", () => {
  const empty = { type: "paragraph" };
  const [line] = body("hello").content ?? [];

  expect(
    trimBody(doc(empty, line, empty, line, paragraph(text("  ")))),
  ).toEqual(doc(line, empty, line));
  expect(trimBody(doc(empty, paragraph(text(" "))))).toBeNull();
  expect(trimBody(null)).toBeNull();
});

it("turns emoji back into characters to edit, with their formatting", () => {
  const stored = doc({
    content: [
      paragraph({
        attrs: { emoji: "🎉", name: "tada" },
        marks: [{ type: "bold" }],
        type: "emoji",
      }),
    ],
    type: "blockquote",
  });

  expect(toEditableBody(stored)).toEqual(
    doc({ content: [paragraph(text("🎉", "bold"))], type: "blockquote" }),
  );
});
