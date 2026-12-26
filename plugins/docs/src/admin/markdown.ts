import type { RichTextNode } from "@vitnode/api/content/rich-text/document";

const paragraph = (value: string): RichTextNode => ({
  type: "paragraph",
  content: value ? [{ type: "text", text: value }] : [],
});

/**
 * Convert only recognized, plain-text Markdown blocks. HTML, JSX and link
 * destinations stay literal so the clipboard never supplies executable MDX.
 * Leave ordinary text and unfinished code fences to the default paste handler.
 */
export const markdownBlocks = (text: string): RichTextNode[] | null => {
  if (!text || text.length > 200_000) return null;
  const lines = text.replaceAll("\r\n", "\n").split("\n");
  if (lines.length > 4000) return null;
  const nodes: RichTextNode[] = [];
  let recognized = false;
  let code: { language: string; lines: string[] } | undefined;
  let list: RichTextNode | undefined;
  for (const line of lines) {
    if (code) {
      if (/^```\s*$/.test(line)) {
        const value = code.lines.join("\n");
        nodes.push({
          type: "codeBlock",
          attrs: { language: code.language },
          content: value ? [{ type: "text", text: value }] : [],
        });
        code = undefined;
      } else {
        code.lines.push(line);
      }
      continue;
    }
    const bullet = /^([-*]|\d+\.)\s+(.+)$/.exec(line);
    if (bullet) {
      const type = bullet[1]?.endsWith(".") ? "orderedList" : "bulletList";
      if (list?.type !== type) {
        list = { type, content: [] };
        nodes.push(list);
      }
      list.content?.push({
        type: "listItem",
        content: [paragraph(bullet[2] ?? "")],
      });
      recognized = true;
      continue;
    }
    list = undefined;
    const fence = /^```([\w+-]*)\s*$/.exec(line);
    const heading = /^(#{1,3})\s+(.+)$/.exec(line);
    if (fence) {
      code = { language: fence[1] ?? "text", lines: [] };
    } else if (heading) {
      nodes.push({
        ...paragraph(heading[2] ?? ""),
        type: "heading",
        attrs: { level: heading[1]?.length ?? 2 },
      });
    } else if (line.startsWith("> ")) {
      nodes.push({ type: "blockquote", content: [paragraph(line.slice(2))] });
    } else {
      if (line.trim()) nodes.push(paragraph(line));
      continue;
    }
    recognized = true;
  }
  return recognized && !code ? nodes : null;
};
