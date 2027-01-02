import { describe, expect, it } from "vitest";

import type { RichTextNode } from "@/content/rich-text/document";

import { richTextToHtml } from "@/content/rich-text/html";

import { markdownToRichText } from "./markdown";

const text = (value: string, ...marks: string[]): RichTextNode => ({
  ...(marks.length > 0 ? { marks: marks.map(type => ({ type })) } : {}),
  text: value,
  type: "text",
});

const paragraph = (...content: RichTextNode[]): RichTextNode => ({
  content,
  type: "paragraph",
});

const item = (...content: RichTextNode[]): RichTextNode => ({
  content,
  type: "listItem",
});

describe("markdownToRichText", () => {
  it.each<[string, string, RichTextNode[]]>([
    [
      "wrapped lines as one paragraph",
      "one\ntwo\n\nthree",
      [paragraph(text("one two")), paragraph(text("three"))],
    ],
    [
      "two trailing spaces as a line break",
      "Mon 7-18  \nSat 8-14",
      [paragraph(text("Mon 7-18"), { type: "hardBreak" }, text("Sat 8-14"))],
    ],
    [
      "marks inside marks",
      "a **b *c*** ~~d~~ `e*f*`",
      [
        paragraph(
          text("a "),
          text("b ", "bold"),
          text("c", "bold", "italic"),
          text(" "),
          text("d", "strike"),
          text(" "),
          text("e*f*", "code"),
        ),
      ],
    ],
    [
      "symbols that mark nothing",
      String.raw`2 * 3 * 4, snake_case_name, \*kept\*`,
      [paragraph(text("2 * 3 * 4, snake_case_name, *kept*"))],
    ],
    [
      "headings no deeper than the editor has",
      "# One\n###### Six",
      [
        { attrs: { level: 1 }, content: [text("One")], type: "heading" },
        { attrs: { level: 4 }, content: [text("Six")], type: "heading" },
      ],
    ],
    [
      "nested lists",
      "- a\n  - b\n- c\n\n3. d\n4. e",
      [
        {
          content: [
            item(paragraph(text("a")), {
              content: [item(paragraph(text("b")))],
              type: "bulletList",
            }),
            item(paragraph(text("c"))),
          ],
          type: "bulletList",
        },
        {
          attrs: { start: 3 },
          content: [item(paragraph(text("d"))), item(paragraph(text("e")))],
          type: "orderedList",
        },
      ],
    ],
    [
      "task lists",
      "- [x] done\n- [ ] open",
      [
        {
          content: [
            {
              attrs: { checked: true },
              content: [paragraph(text("done"))],
              type: "taskItem",
            },
            {
              attrs: { checked: false },
              content: [paragraph(text("open"))],
              type: "taskItem",
            },
          ],
          type: "taskList",
        },
      ],
    ],
    [
      "code without reading what is in it",
      "```ts\n# no *heading*\n\n- no list\n```",
      [
        {
          attrs: { language: "ts" },
          content: [text("# no *heading*\n\n- no list")],
          type: "codeBlock",
        },
      ],
    ],
    [
      "tables",
      "| A | B |\n| --- | --- |\n| 1 | 2 |",
      [
        {
          content: [
            {
              content: [
                { content: [paragraph(text("A"))], type: "tableHeader" },
                { content: [paragraph(text("B"))], type: "tableHeader" },
              ],
              type: "tableRow",
            },
            {
              content: [
                { content: [paragraph(text("1"))], type: "tableCell" },
                { content: [paragraph(text("2"))], type: "tableCell" },
              ],
              type: "tableRow",
            },
          ],
          type: "table",
        },
      ],
    ],
    ["an empty text", "  \n", [{ type: "paragraph" }]],
  ])("reads %s", (_, markdown, content) => {
    expect(markdownToRichText(markdown)).toEqual({ content, type: "doc" });
  });

  it("links addresses, but never a script", () => {
    const html = richTextToHtml(
      markdownToRichText(
        "[docs](https://a.test/x), https://b.test/y. [bad](javascript:alert)",
      ),
    );

    expect(html).toContain('href="https://a.test/x"');
    expect(html).toContain('href="https://b.test/y"');
    expect(html).not.toContain("javascript:");
  });
});
