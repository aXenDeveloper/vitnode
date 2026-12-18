import type { RichTextNode } from "./document";

import { richTextMentionOf } from "./mentions";

const PLAIN_TEXT_MAX_DEPTH = 256;

const inlineText = (node: RichTextNode): string => {
  switch (node.type) {
    case "emoji": {
      const emoji = node.attrs?.emoji;
      const name = node.attrs?.name;
      if (typeof emoji === "string" && emoji !== "") return emoji;

      return typeof name === "string" && name !== "" ? `:${name}:` : "";
    }
    case "hardBreak":
      return "\n";
    case "mention": {
      const mention = richTextMentionOf(node);

      return mention ? `@${mention.label}` : "";
    }
    case "text":
      return typeof node.text === "string" ? node.text : "";
    default: {
      const label = node.attrs?.label;

      return typeof label === "string" ? label : "";
    }
  }
};

const textOf = (node: RichTextNode, depth: number): string => {
  if (depth > PLAIN_TEXT_MAX_DEPTH) return "";

  const { content } = node;
  if (!Array.isArray(content) || !content.length) return inlineText(node);

  const inline = content.some(child => child.type === "text");
  const separator = node.type === "tableRow" ? " " : "\n";
  let text = "";
  for (const child of content) {
    if (inline) {
      text += child.content?.length
        ? textOf(child, depth + 1)
        : inlineText(child);
      continue;
    }
    const block = textOf(child, depth + 1).trim();
    if (block) text += text ? separator + block : block;
  }
  return text;
};

/**
 * Flattens a rich-text document to plain text - block nodes on their own
 * lines, emojis and mentions as text - for excerpts, search and meta tags.
 */
export const richTextToPlainText = (
  doc: null | RichTextNode | undefined,
): string => {
  if (!doc || typeof doc !== "object") return "";

  return textOf(doc, 0).trim();
};

/** A single-line prefix for excerpts. Request one extra character to detect truncation. */
export const richTextPreview = (
  doc: null | RichTextNode | undefined,
  limit: number,
): string => {
  const blocks = doc?.content;
  if (
    !Array.isArray(blocks) ||
    !blocks.length ||
    blocks.some(child => child.type === "text")
  ) {
    return richTextToPlainText(doc).replace(/\s+/g, " ").slice(0, limit);
  }

  let result = "";
  for (const block of blocks) {
    const text = textOf(block, 1).trim();
    if (!text) continue;
    if (result) result += " ";
    result += text.replace(/\s+/g, " ");
    if (result.length >= limit) return result.slice(0, limit);
  }
  return result;
};
