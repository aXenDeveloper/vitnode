import type { RichTextNode } from "./document";

import { richTextMentionOf } from "./mentions";
import { RICH_TEXT_SPOILER_NODE } from "./spoiler";

const PLAIN_TEXT_MAX_DEPTH = 256;

export interface RichTextPlainTextOptions {
  /**
   * `"omit"` leaves out text inside spoilers, for anything shown to readers
   * outside the document: search results, meta tags, previews. Defaults to
   * `"include"`.
   */
  spoilers?: "include" | "omit";
}

const OMIT_SPOILERS: RichTextPlainTextOptions = { spoilers: "omit" };

const INLINE_NODES: ReadonlySet<string> = new Set([
  "emoji",
  "hardBreak",
  "mention",
  "text",
]);

const hasInlineContent = (content: readonly RichTextNode[]): boolean =>
  content.some(child => INLINE_NODES.has(child.type));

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

const textOf = (
  node: RichTextNode,
  depth: number,
  options: RichTextPlainTextOptions,
): string => {
  if (depth > PLAIN_TEXT_MAX_DEPTH) return "";
  if (options.spoilers === "omit" && node.type === RICH_TEXT_SPOILER_NODE) {
    return "";
  }

  const { content } = node;
  if (!Array.isArray(content) || !content.length) return inlineText(node);

  const inline = hasInlineContent(content);
  const separator = node.type === "tableRow" ? " " : "\n";
  let text = "";
  for (const child of content) {
    if (inline) {
      text += child.content?.length
        ? textOf(child, depth + 1, options)
        : inlineText(child);
      continue;
    }
    const block = textOf(child, depth + 1, options).trim();
    if (block) text += text ? separator + block : block;
  }
  return text;
};

/**
 * Flattens a rich-text document to plain text - block nodes on their own
 * lines, emojis and mentions as text - for search, meta tags and word counts.
 * Pass `{ spoilers: "omit" }` when readers see the result outside the document.
 */
export const richTextToPlainText = (
  doc: null | RichTextNode | undefined,
  options: RichTextPlainTextOptions = {},
): string => {
  if (!doc || typeof doc !== "object") return "";

  return textOf(doc, 0, options).trim();
};

/**
 * A single-line prefix for excerpts, without text inside spoilers. Request one
 * extra character to detect truncation.
 */
export const richTextPreview = (
  doc: null | RichTextNode | undefined,
  limit: number,
): string => {
  const blocks = doc?.content;
  if (!Array.isArray(blocks) || !blocks.length || hasInlineContent(blocks)) {
    return richTextToPlainText(doc, OMIT_SPOILERS)
      .replace(/\s+/g, " ")
      .slice(0, limit);
  }

  let result = "";
  for (const block of blocks) {
    const text = textOf(block, 1, OMIT_SPOILERS).trim();
    if (!text) continue;
    if (result) result += " ";
    result += text.replace(/\s+/g, " ");
    if (result.length >= limit) return result.slice(0, limit);
  }
  return result;
};

/**
 * One line of the document's text, at most `length` characters, cut at a word
 * and ended with "…" when there is more. Text inside spoilers is left out.
 *
 * @example
 * richTextExcerpt(topic.body, 280);
 */
export const richTextExcerpt = (
  doc: null | RichTextNode | undefined,
  length: number,
): string => {
  const text = richTextPreview(doc, length + 1);
  if (text.length <= length) return text;

  const cut = text.slice(0, length);
  const lastSpace = cut.lastIndexOf(" ");

  return `${(lastSpace > length / 2 ? cut.slice(0, lastSpace) : cut).trimEnd()}…`;
};
