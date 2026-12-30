import type {
  RichTextDocument,
  RichTextNode,
} from "@vitnode/api/content/rich-text/document";

import { richTextMentionOf } from "@vitnode/api/content/rich-text/mentions";

/** What a message holds that is only files or a page. */
export const EMPTY_BODY: RichTextDocument = {
  content: [{ type: "paragraph" }],
  type: "doc",
};

const inlineText = (node: RichTextNode): string => {
  switch (node.type) {
    case "emoji": {
      const { emoji, name } = node.attrs ?? {};

      return typeof emoji === "string" ? emoji : `:${String(name)}:`;
    }
    case "hardBreak":
      return "\n";
    case "mention":
      return `@${richTextMentionOf(node)?.label ?? ""}`;
    case "mentionAll":
      return "@all";
    default:
      return node.text ?? "";
  }
};

/** The visible text, counted the way the server counts the length limit. */
export const bodyToText = (node: null | RichTextNode): string => {
  if (!node) return "";
  if (!node.content) return inlineText(node);
  const parts = node.content.map(bodyToText);

  return node.type === "paragraph" || node.type === "codeBlock"
    ? parts.join("")
    : parts.filter(Boolean).join("\n");
};

/** Plain text as a body, one paragraph per line; `null` for nothing but spaces. */
export const textToBody = (text: string): null | RichTextDocument =>
  text.trim() === ""
    ? null
    : {
        content: text
          .split("\n")
          .map(line =>
            line === ""
              ? { type: "paragraph" }
              : { content: [{ text: line, type: "text" }], type: "paragraph" },
          ),
        type: "doc",
      };

// The same patterns the rich field turns into formatting while someone types.
const TYPED_MARKS =
  /(^|\s)(?:(\*\*|__)(?!\s)([^*_]+)\2|([*_])(?!\s)([^*_]+)\4|~~(?!\s)([^~]+)~~|`([^`]+)`)(?=$|[\s.,;:!?)])/g;

const formatLine = (line: string): RichTextNode[] => {
  const nodes: RichTextNode[] = [];
  let end = 0;
  const addPlain = (text: string) => {
    if (text !== "") nodes.push({ text, type: "text" });
  };
  for (const match of line.matchAll(TYPED_MARKS)) {
    const [whole, lead, , bold, , italic, strike, code] = match;
    addPlain(line.slice(end, match.index) + lead);
    const [type, text] = bold
      ? ["bold", bold]
      : italic
        ? ["italic", italic]
        : strike
          ? ["strike", strike]
          : ["code", code];
    nodes.push({ marks: [{ type }], text, type: "text" });
    end = match.index + whole.length;
  }
  addPlain(line.slice(end));

  return nodes;
};

/**
 * Text typed before the rich field was ready, with `**bold**` and the like as
 * formatting, so the result does not depend on how fast the field loaded.
 */
export const typedToBody = (text: string): null | RichTextDocument =>
  text.trim() === ""
    ? textToBody(text)
    : {
        content: text
          .split("\n")
          .map(line =>
            line === ""
              ? { type: "paragraph" }
              : { content: formatLine(line), type: "paragraph" },
          ),
        type: "doc",
      };

const isBlank = (node: RichTextNode): boolean =>
  node.type === "paragraph" && bodyToText(node).trim() === "";

/** The body to send, without empty lines around it; `null` when nothing is left. */
export const trimBody = (
  body: null | RichTextDocument,
): null | RichTextDocument => {
  const content = [...(body?.content ?? [])];
  while (content.length > 0 && isBlank(content[0])) content.shift();
  while (content.length > 0 && isBlank(content[content.length - 1])) {
    content.pop();
  }

  return content.length > 0 &&
    bodyToText({ content, type: "doc" }).trim() !== ""
    ? { content, type: "doc" }
    : null;
};

/** Emoji nodes become characters: the composer writes emoji as plain text. */
export const toEditableBody = (body: RichTextDocument): RichTextDocument => {
  const visit = (node: RichTextNode): RichTextNode =>
    node.type === "emoji"
      ? { marks: node.marks, text: inlineText(node), type: "text" }
      : node.content
        ? { ...node, content: node.content.map(visit) }
        : node;

  return { ...body, content: (body.content ?? []).map(visit) };
};
