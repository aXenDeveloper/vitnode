import type {
  RichTextDocument,
  RichTextNode,
} from "@vitnode/core/content/rich-text";

import {
  RICH_TEXT_SPOILER_NODE,
  richTextToPlainText,
} from "@vitnode/core/content/rich-text";

const WORDS_PER_MINUTE = 220;

export interface PostHeading {
  id: string;
  level: 2 | 3;
  title: string;
}

export interface PostOutline {
  headingId: (node: RichTextNode) => string | undefined;
  headings: PostHeading[];
}

const textOf = (node: RichTextNode): string => {
  if (typeof node.text === "string") return node.text;
  let text = "";
  if (node.content) for (const child of node.content) text += textOf(child);
  return text;
};

const slugify = (value: string) =>
  value
    .toLowerCase()
    .normalize("NFKD")
    .replace(/\p{Mark}/gu, "")
    .replace(/[^\p{Letter}\p{Number}]+/gu, "-")
    .replace(/^-+|-+$/g, "");

const tocLevel = (level: unknown): 2 | 3 | null => {
  if (level === 3) return 3;
  if (level === 1 || level === 2) return 2;

  return null;
};

export const postOutline = (
  document: null | RichTextDocument | undefined,
): PostOutline => {
  const ids = new WeakMap<RichTextNode, string>();
  const used = new Map<string, number>();
  const headings: PostHeading[] = [];

  const visit = (node: RichTextNode) => {
    // The outline would name what the spoiler hides.
    if (node.type === RICH_TEXT_SPOILER_NODE) return;
    if (node.type === "heading") {
      const title = textOf(node).trim();
      const base = slugify(title) || "section";
      let count = (used.get(base) ?? 0) + 1;
      // The id may be taken: a second "Setup" beside a heading "Setup 2".
      while (count > 1 && used.has(`${base}-${count}`)) count++;
      used.set(base, count);
      const id = count === 1 ? base : `${base}-${count}`;
      if (count > 1) used.set(id, 1);
      ids.set(node, id);

      const level = tocLevel(node.attrs?.level);
      if (level && title) headings.push({ id, level, title });

      return;
    }

    if (node.content) {
      for (const child of node.content) {
        if (child.type === "heading" || child.content?.length) visit(child);
      }
    }
  };

  for (const node of document?.content ?? []) visit(node);

  return { headingId: node => ids.get(node), headings };
};

export const postReadingMinutes = (
  document: null | RichTextDocument | undefined,
): number => {
  const text = richTextToPlainText(document);
  const word = /\S+/gu;
  let words = 0;
  while (word.test(text)) words++;

  return Math.max(1, Math.round(words / WORDS_PER_MINUTE));
};
