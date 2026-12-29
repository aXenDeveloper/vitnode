import { expect, it } from "vitest";

import { postOutline, postReadingMinutes } from "./post-outline";

it("counts words spanning inline marks and rounds only at the half-minute boundary", () => {
  const minutes = (start: string) =>
    postReadingMinutes({
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [
            { type: "text", text: start },
            { type: "text", text: "word", marks: [{ type: "bold" }] },
            { type: "text", text: "\u00a0zażółć\t".repeat(328) },
          ],
        },
      ],
    });
  expect(postReadingMinutes(null)).toBe(1);
  expect(minutes("one")).toBe(1);
  expect(minutes("one\n")).toBe(2);
});

it("keeps anchors for nested and empty headings and joins text across marks", () => {
  const heading = {
    type: "heading",
    attrs: { level: 2 },
    content: [
      { type: "text", text: "Café " },
      { type: "text", text: "news", marks: [{ type: "bold" }] },
    ],
  };
  const duplicate = { ...heading };
  const empty = { type: "heading" };
  const outline = postOutline({
    type: "doc",
    content: [empty, heading, { type: "blockquote", content: [duplicate] }],
  });
  expect(outline.headingId(empty)).toBe("section");
  expect(outline.headingId(duplicate)).toBe("cafe-news-2");
  expect(outline.headings).toEqual([
    { title: "Café news", level: 2, id: "cafe-news" },
    { title: "Café news", level: 2, id: "cafe-news-2" },
  ]);
});
