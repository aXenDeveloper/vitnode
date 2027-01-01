import { expect, it } from "vitest";

import { richTextToHtml } from "./html";

const render = (source: string) =>
  richTextToHtml({
    type: "doc",
    content: [
      {
        type: "blockquote",
        attrs: { author: "<Alex>", source },
        content: [
          { type: "paragraph", content: [{ type: "text", text: "Hello" }] },
        ],
      },
    ],
  });

it("quotes a snapshot and only links to a local comment", () => {
  expect(render("/forum/topic#comment-42")).toContain(
    'href="/forum/topic#comment-42"',
  );
  for (const address of [
    "//example.org",
    "/\\example.org",
    "javascript:void(0)",
  ]) {
    const html = render(address);
    expect(html).not.toContain("href=");
    expect(html).toContain("&lt;Alex&gt;");
    expect(html).toContain("Hello");
  }
});
