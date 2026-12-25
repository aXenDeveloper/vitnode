import { describe, expect, it } from "vitest";

import { doc, refusalOf } from "@/tests/world";

import { cleanBody, isBodyEmpty, previewOf, resolveMentions } from "./body";

const LIMIT = { maxLength: 100 };
const spoiler = (text: string) => ({
  marks: [{ type: "spoiler" }],
  text,
  type: "text",
});
const link = (href: null | string) => ({
  marks: [{ attrs: { href }, type: "link" }, { type: "bold" }],
  text: "here",
  type: "text",
});
const mention = (id: number | string, label = "Admin") => ({
  attrs: { id, label },
  type: "mention",
});
const block = (...content: object[]) => ({ content, type: "doc" });
const clean = (input: unknown) => cleanBody(input, LIMIT);

describe("cleanBody", () => {
  it("rebuilds a body without what the client made up", () => {
    const { body } = clean({
      attrs: { id: "x" },
      content: [
        {
          attrs: { class: "fixed inset-0", style: "color:red" },
          content: [
            {
              attrs: { onclick: "x()" },
              marks: [],
              text: "a\0b",
              type: "text",
            },
          ],
          type: "paragraph",
        },
      ],
      type: "doc",
    });

    expect(body).toEqual(doc("ab"));
  });

  it.each([
    ["an image", block({ attrs: { src: "https://x.test" }, type: "image" })],
    ["a heading", block({ content: [], type: "heading" })],
    ["text outside a paragraph", block({ text: "x", type: "text" })],
    ["a list item outside a list", block({ content: [], type: "listItem" })],
    [
      "a mention in a code block",
      block({ content: [mention(2)], type: "codeBlock" }),
    ],
    ["empty text", doc({ text: "", type: "text" })],
    [
      "an unknown mark",
      doc({ marks: [{ type: "textStyle" }], text: "x", type: "text" }),
    ],
    ["a mention of nobody", doc(mention("2; drop"))],
    ["an emoji that is text", doc({ attrs: { emoji: "hi" }, type: "emoji" })],
    ["content that is not a list", { content: "x", type: "doc" }],
    ["a string", "hello"],
  ])("refuses %s", async (_, input) => {
    expect(await refusalOf(() => clean(input))).toEqual({
      code: "invalid_content",
      status: 422,
    });
  });

  it("refuses nesting and node counts a renderer would choke on", async () => {
    let deep: object = {
      content: [{ text: "x", type: "text" }],
      type: "paragraph",
    };
    for (let level = 0; level < 12; level += 1) {
      deep = { content: [deep], type: "blockquote" };
    }
    const wide = block(
      ...Array.from({ length: 3000 }, () => ({ type: "paragraph" })),
    );

    expect((await refusalOf(() => clean(block(deep))))?.code).toBe(
      "invalid_content",
    );
    expect((await refusalOf(() => clean(wide)))?.code).toBe("invalid_content");
  });

  it("counts everything a reader can see against the limit, spoilers too", async () => {
    expect(clean(doc("x".repeat(60), spoiler("y".repeat(40)))).text).toBe(
      "x".repeat(60),
    );
    expect(
      await refusalOf(() =>
        clean(doc("x".repeat(60), spoiler("y".repeat(41)))),
      ),
    ).toEqual({ code: "too_long", limit: 100, status: 422 });
  });

  it("counts the spaces around the text too", async () => {
    for (const text of [`hi${" ".repeat(99)}`, `${"\n".repeat(99)}hi`]) {
      expect(await refusalOf(() => clean(doc(text)))).toMatchObject({
        code: "too_long",
      });
    }
  });

  it("refuses a short text buried in formatting and link addresses", async () => {
    const heavy = Array.from({ length: 40 }, (_, index) => ({
      marks: [
        {
          attrs: { href: `https://x.test/${index}/${"a".repeat(1900)}` },
          type: "link",
        },
      ],
      text: "a",
      type: "text",
    }));

    expect(clean(doc(...heavy.slice(0, 5))).text).toBe("aaaaa");
    expect(await refusalOf(() => clean(doc(...heavy)))).toMatchObject({
      code: "invalid_content",
    });
  });

  it("drops halves of an emoji, which JSON columns refuse", () => {
    const { body } = clean(doc("a\uD83D b\0", mention(2, "Ben\uDE00")));

    expect(JSON.stringify(body)).toBe(
      JSON.stringify(body).replaceAll(/\\u(?:d|0000)/gi, ""),
    );
  });

  it.each([
    "https://vitnode.com/a?b=c",
    "mailto:ava@example.com",
    "/forum/topic/1",
  ])("keeps the link %s", href => {
    expect(clean(doc(link(href))).body).toEqual(
      doc({
        marks: [{ attrs: { href }, type: "link" }, { type: "bold" }],
        text: "here",
        type: "text",
      }),
    );
  });

  it.each([
    "javascript:alert(1)",
    " java\nscript:alert(1)",
    "data:text/html,x",
    "tel:123",
    "//evil.test",
    "/\\evil.test",
    "/\t/evil.test",
    "/\n/evil.test",
    "https://x.test/\uD800",
    "#top",
    `https://x.test/${"a".repeat(2048)}`,
    null,
  ])("keeps the words but not the link %j", href => {
    expect(clean(doc(link(href))).body).toEqual(
      doc({ marks: [{ type: "bold" }], text: "here", type: "text" }),
    );
  });

  it("keeps a code block's known language and nothing but its text", () => {
    const code = (language: string) =>
      clean(
        block({
          attrs: { language, title: "x" },
          content: [{ marks: [{ type: "bold" }], text: "a < b", type: "text" }],
          type: "codeBlock",
        }),
      ).body.content?.[0];
    const content = [{ text: "a < b", type: "text" }];

    expect(code("typescript")).toEqual({
      attrs: { language: "typescript" },
      content,
      type: "codeBlock",
    });
    expect(code('ts" onload="x')).toEqual({ content, type: "codeBlock" });
  });
});

describe("spoilers", () => {
  const { body, text } = clean(
    doc("The killer is ", spoiler("the "), spoiler("butler"), "!"),
  );

  it("are left out of the text search and AI read", () => {
    expect(text).toBe("The killer is !");
  });

  it("are one mask in previews", () => {
    expect(previewOf(body)).toBe("The killer is ▒▒▒!");
  });

  it("alone still make a message", () => {
    const only = clean(doc(spoiler("x")));

    expect(only.text).toBe("");
    expect(isBodyEmpty(only.body)).toBe(false);
    expect(isBodyEmpty(clean(doc("  ")).body)).toBe(true);
  });
});

describe("previewOf", () => {
  it("cuts a long line without leaving half an emoji", () => {
    const preview = previewOf(clean(doc(`${"a".repeat(8)}😀bcd`)).body, 10);

    expect(preview).toBe(`${"a".repeat(8)}…`);
  });
});

describe("resolveMentions", () => {
  const { body, mentionIds, mentionsAll } = clean(
    doc(mention(2, "Site owner"), " ", mention(3), " ", { type: "mentionAll" }),
  );

  it("finds who the client named, once each", () => {
    expect(mentionIds).toEqual([2, 3]);
    expect(mentionsAll).toBe(true);
  });

  it("puts real names on people who are here and mentions nobody else", () => {
    const resolved = resolveMentions(body, {
      mentionAll: false,
      people: new Map([[2, { name: "Ben", nameCode: "ben" }]]),
    });

    expect(resolved).toEqual({
      body: doc(
        { attrs: { id: 2, label: "Ben", nameCode: "ben" }, type: "mention" },
        " ",
        "@Admin",
        " ",
        "@all",
      ),
      mentionIds: [2],
      mentionsAll: false,
      text: "@Ben @Admin @all",
    });
  });
});
