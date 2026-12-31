import { expect, it } from "vitest";

import { readContainerDocument } from "./container-document";

it("opens a formatted introduction without interpreting the summary as HTML", () => {
  const doc = {
    type: "doc",
    content: [
      {
        type: "paragraph",
        content: [{ type: "text", text: "Welcome", marks: [{ type: "bold" }] }],
      },
    ],
  };
  expect(readContainerDocument(JSON.stringify(doc))).toMatchObject(doc);
  for (const value of [
    undefined,
    null,
    "<strong>Old description</strong>",
    '{"type":"doc","content":[]}',
    "x".repeat(32001),
  ])
    expect(readContainerDocument(value)).toBeNull();
});
