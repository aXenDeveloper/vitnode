import type {
  RichTextDocument,
  RichTextMark,
  RichTextNode,
} from "@vitnode/api/content/rich-text";

import {
  richTextMentionOf,
  sanitizeRichTextHref,
} from "@vitnode/api/content/rich-text";
import { sanitizeRichTextCodeLanguage } from "@vitnode/api/content/rich-text/elements";
import { isSingleEmoji } from "@vitnode/api/lib/emoji-icon";

import type { CHAT_MARKS, CHAT_NODES } from "@/contract/messages";

import { cleanText } from "@/contract/text";

import { refuse } from "./errors";

type ChatNode = (typeof CHAT_NODES)[number];
type ChatMark = (typeof CHAT_MARKS)[number];

const MAX_DEPTH = 12;
const MAX_NODES = 3000;
const MAX_HREF = 2048;
/** Room for formatting and links on top of the text, in characters of JSON. */
const MARKUP_ALLOWANCE = 32_768;
const EMOJI_NAME = /^[\w+-]{1,64}$/;

const BLOCKS: ReadonlySet<string> = new Set<ChatNode>([
  "blockquote",
  "bulletList",
  "codeBlock",
  "orderedList",
  "paragraph",
]);
const INLINE: ReadonlySet<string> = new Set<ChatNode>([
  "emoji",
  "hardBreak",
  "mention",
  "mentionAll",
  "text",
]);
const CHILDREN: Partial<Record<ChatNode, ReadonlySet<string>>> = {
  blockquote: BLOCKS,
  bulletList: new Set<ChatNode>(["listItem"]),
  codeBlock: new Set<ChatNode>(["text"]),
  doc: BLOCKS,
  listItem: BLOCKS,
  orderedList: new Set<ChatNode>(["listItem"]),
  paragraph: INLINE,
};
const PLAIN_MARKS: ReadonlySet<string> = new Set<ChatMark>([
  "bold",
  "code",
  "italic",
  "spoiler",
  "strike",
  "underline",
]);

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const isSpoiler = (node: RichTextNode): boolean =>
  node.marks?.some(mark => mark.type === "spoiler") ?? false;

/** Only web and mail addresses, or a path on this site. */
const cleanHref = (value: unknown): null | string => {
  const href = sanitizeRichTextHref(value);
  if (!href || href.length > MAX_HREF || !href.isWellFormed()) return null;
  // Browsers drop a tab or line break, which turns "/\t/site" into "//site".
  if (/\p{Cc}/u.test(href)) return null;
  if (/^(?:https?|mailto):/i.test(href)) return href;

  return href.startsWith("/") && !/^\/[/\\]/.test(href) ? href : null;
};

const cleanMarks = (value: unknown): RichTextMark[] => {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.length > 10) {
    return refuse("invalid_content");
  }
  const marks = new Map<string, RichTextMark>();
  for (const mark of value as unknown[]) {
    if (!isObject(mark) || typeof mark.type !== "string") {
      return refuse("invalid_content");
    }
    if (PLAIN_MARKS.has(mark.type)) {
      marks.set(mark.type, { type: mark.type });
      continue;
    }
    if (mark.type !== "link") return refuse("invalid_content");
    // An unsafe address loses the link, not the words.
    const href = cleanHref(isObject(mark.attrs) ? mark.attrs.href : null);
    if (href) marks.set("link", { attrs: { href }, type: "link" });
  }

  return [...marks.values()];
};

const cleanEmoji = (attrs: Record<string, unknown>): RichTextNode => {
  const name =
    typeof attrs.name === "string" && EMOJI_NAME.test(attrs.name)
      ? attrs.name
      : null;
  const emoji =
    typeof attrs.emoji === "string" && isSingleEmoji(attrs.emoji)
      ? attrs.emoji
      : null;
  if (!name && !emoji) return refuse("invalid_content");

  return { attrs: { emoji, name }, type: "emoji" };
};

const cleanNode = (
  value: unknown,
  allowed: ReadonlySet<string>,
  depth: number,
  budget: { nodes: number },
): RichTextNode => {
  budget.nodes += 1;
  if (
    !isObject(value) ||
    typeof value.type !== "string" ||
    !allowed.has(value.type) ||
    depth > MAX_DEPTH ||
    budget.nodes > MAX_NODES
  ) {
    return refuse("invalid_content");
  }
  const type = value.type as ChatNode;
  const attrs = isObject(value.attrs) ? value.attrs : {};

  if (type === "text") {
    if (typeof value.text !== "string" || value.text === "") {
      return refuse("invalid_content");
    }
    const marks = cleanMarks(value.marks);

    return {
      ...(marks.length > 0 && { marks }),
      text: cleanText(value.text),
      type,
    };
  }
  if (INLINE.has(type)) {
    const marks = cleanMarks(value.marks);
    const withMarks = marks.length > 0 ? { marks } : {};
    if (type === "emoji") return { ...cleanEmoji(attrs), ...withMarks };
    if (type === "mention") {
      const mention = richTextMentionOf({
        attrs: { id: attrs.id, label: attrs.label } as RichTextNode["attrs"],
        type,
      });
      if (!mention) return refuse("invalid_content");

      return {
        ...withMarks,
        attrs: {
          id: mention.id,
          label: cleanText(mention.label),
          nameCode: null,
        },
        type,
      };
    }

    return { ...withMarks, type };
  }

  if (value.content !== undefined && !Array.isArray(value.content)) {
    return refuse("invalid_content");
  }
  const children = (value.content ?? []) as unknown[];
  const content = children.map(child =>
    cleanNode(child, CHILDREN[type] ?? new Set(), depth + 1, budget),
  );
  if (type === "codeBlock") {
    const language = sanitizeRichTextCodeLanguage(attrs.language);

    return {
      ...(language && { attrs: { language } }),
      content: content.map(node => ({ text: node.text ?? "", type: "text" })),
      type,
    };
  }
  if (type === "orderedList") {
    const { start } = attrs;

    return {
      ...(typeof start === "number" &&
        Number.isInteger(start) &&
        start > 1 &&
        start < 1_000_000 && { attrs: { start } }),
      content,
      type,
    };
  }

  return { ...(content.length > 0 && { content }), type };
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

const textOf = (
  node: RichTextNode,
  spoiler: (text: string) => string,
): string => {
  if (INLINE.has(node.type)) {
    const text = inlineText(node);

    return isSpoiler(node) ? spoiler(text) : text;
  }
  const parts = (node.content ?? []).map(child => textOf(child, spoiler));

  return node.type === "paragraph" || node.type === "codeBlock"
    ? parts.join("")
    : parts.filter(Boolean).join("\n");
};

/** Everything a reader can see, spoilers included. What the length limit counts. */
const visibleText = (doc: RichTextNode): string => textOf(doc, text => text);

/** The stored text of a body: what search, previews and AI may read. Spoilers are left out. */
export const bodyText = (doc: RichTextDocument): string =>
  textOf(doc, () => " ")
    .replace(/[^\S\n]+/g, " ")
    .trim();

/** Every node of a body rebuilt by `change`; `null` drops one. */
const mapInline = (
  node: RichTextNode,
  change: (node: RichTextNode) => null | RichTextNode,
): RichTextNode =>
  node.content
    ? {
        ...node,
        content: node.content.flatMap(child => {
          if (!INLINE.has(child.type)) return [mapInline(child, change)];
          const next = change(child);

          return next ? [next] : [];
        }),
      }
    : node;

/** The ids mention nodes name, once each, in order, and whether there is an @all. */
const mentionsOf = (
  doc: RichTextNode,
): { mentionIds: number[]; mentionsAll: boolean } => {
  const ids = new Set<number>();
  let mentionsAll = false;
  mapInline(doc, node => {
    const mention = richTextMentionOf(node);
    if (mention) ids.add(mention.id);
    if (node.type === "mentionAll") mentionsAll = true;

    return node;
  });

  return { mentionIds: [...ids], mentionsAll };
};

export interface CleanBody {
  body: RichTextDocument;
  mentionIds: number[];
  mentionsAll: boolean;
  /** Empty for a body of only spoilers, files or whitespace. */
  text: string;
}

const describe = (body: RichTextDocument): CleanBody => ({
  body,
  text: bodyText(body),
  ...mentionsOf(body),
});

/** Whether a body shows nothing: only then does a message need a file. */
export const isBodyEmpty = (doc: RichTextDocument): boolean =>
  visibleText(doc).trim() === "";

/**
 * Rebuilds a body from the nodes, marks and attributes chats allow, so nothing
 * a client invented is ever stored. Mentions keep the client's label until
 * {@link resolveMentions} replaces it. An empty body is allowed: whoever writes
 * the message decides whether files make up for it.
 *
 * @throws `invalid_content` for anything outside the allowed schema or with far
 * more markup than text, and `too_long` above `maxLength` characters, spaces
 * included.
 */
export const cleanBody = (
  input: unknown,
  { maxLength }: { maxLength: number },
): CleanBody => {
  const doc = cleanNode(input, new Set(["doc"]), 0, { nodes: 0 });
  const body: RichTextDocument = {
    content: doc.content ?? [{ type: "paragraph" }],
    type: "doc",
  };
  if (visibleText(body).length > maxLength) {
    refuse("too_long", { limit: maxLength });
  }
  // Link addresses and formatting are not counted above, but every reader loads them.
  if (JSON.stringify(body).length > maxLength * 4 + MARKUP_ALLOWANCE) {
    refuse("invalid_content");
  }

  return describe(body);
};

/**
 * Keeps only mentions of `people`, under their real names; every other one
 * becomes plain text and mentions nobody. `mentionAll: false` does the same to
 * an @all.
 */
export const resolveMentions = (
  doc: RichTextDocument,
  {
    mentionAll,
    people,
  }: {
    mentionAll: boolean;
    people: ReadonlyMap<number, { name: string; nameCode: string }>;
  },
): CleanBody => {
  const asText = (node: RichTextNode): RichTextNode => ({
    ...(node.marks && { marks: node.marks }),
    text: inlineText(node),
    type: "text",
  });
  const body = mapInline(doc, node => {
    if (node.type === "mentionAll" && !mentionAll) return asText(node);
    if (node.type !== "mention") return node;
    const id = richTextMentionOf(node)?.id;
    const person = id === undefined ? undefined : people.get(id);
    if (id === undefined || !person) return asText(node);

    return {
      ...node,
      attrs: { id, label: person.name, nameCode: person.nameCode },
    };
  }) as RichTextDocument;

  return describe(body);
};

const SPOILER_MASK = "▒▒▒";

/** One line of a body for lists, quotes and toasts, at most `max` characters. Spoilers are masked. */
export const previewOf = (
  body: null | RichTextDocument | undefined,
  max = 140,
): string => {
  if (!body) return "";
  const line = textOf(body, () => SPOILER_MASK)
    .replaceAll(new RegExp(`(?:${SPOILER_MASK})+`, "g"), SPOILER_MASK)
    .replace(/\s+/g, " ")
    .trim();
  if (line.length <= max) return line;

  return `${line
    .slice(0, max - 1)
    .replace(/[\uD800-\uDBFF]$/, "")
    .trimEnd()}…`;
};
