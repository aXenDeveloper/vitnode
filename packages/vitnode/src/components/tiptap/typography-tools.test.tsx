import { Editor } from "@tiptap/react";
import { richTextToHtml } from "@vitnode/api/content/rich-text/html";
import { expect, it } from "vitest";

import { createTipTapExtensions } from "./extension";
import { toRichTextDocument } from "./rich-text-json";

it("round trips headings and inline typography through the public renderer", () => {
  const editor = new Editor({
    extensions: createTipTapExtensions(),
    content:
      '<h6>Water</h6><p style="line-height: 2"><abbr title="Total dissolved solids">TDS</abbr> H<sub>2</sub>O m<sup>2</sup></p>',
  });
  try {
    const html = richTextToHtml(toRichTextDocument(editor.getJSON()));
    expect(html).toContain("<h6>Water</h6>");
    expect(html).toContain('title="Total dissolved solids"');
    expect(html).toContain("H<sub>2</sub>O m<sup>2</sup>");
    expect(html).toContain("line-height: 2");
  } finally {
    editor.destroy();
  }
});
