import { expect, it } from "vitest";

import { markdownBlocks } from "./markdown";

it("keeps pasted component markup literal, including inside fenced code", () => {
  const blocks = markdownBlocks("## Notes\n<Demo />\n```tsx\n<Demo />\n```");
  expect(blocks?.map(block => block.type)).toEqual([
    "heading",
    "paragraph",
    "codeBlock",
  ]);
  expect(blocks?.[1]?.content?.[0]?.text).toBe("<Demo />");
  expect(blocks?.[2]?.content?.[0]?.text).toBe("<Demo />");
});

it("keeps ordered and unordered lists separate", () => {
  const blocks = markdownBlocks("1. One\n2. Two\n- Alternative");
  expect(blocks?.map(block => block.type)).toEqual([
    "orderedList",
    "bulletList",
  ]);
  expect(blocks?.[0]?.content).toHaveLength(2);
});

it.each(["Hello", "```tsx\nunfinished"])(
  "leaves %s to the normal clipboard handler",
  value => {
    expect(markdownBlocks(value)).toBeNull();
  },
);
