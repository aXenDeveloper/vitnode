import type {
  RichTextDocument,
  RichTextNode,
} from "@vitnode/api/content/rich-text";

import { richTextToPlainText } from "@vitnode/api/content/rich-text";

import type { TableOfContentsHeading } from "@/components/table-of-contents";

export interface LegalOutline {
  /** The `id` a heading node renders with, for the contents links. */
  headingId: (node: RichTextNode) => string | undefined;
  /** Level 2 and 3 headings, in order (level 1 counts as 2). */
  headings: TableOfContentsHeading[];
}

/** Keeps every script's letters, so non-Latin headings still get readable ids. */
export const legalSlug = (value: string) =>
  value
    .toLowerCase()
    .normalize("NFKD")
    .replace(/\p{Mark}/gu, "")
    .replace(/[^\p{Letter}\p{Number}]+/gu, "-")
    .replace(/^-+|-+$/g, "");

/** A legal text's headings with unique, readable ids ("your-account", "your-account-2"). */
export const legalOutline = (body: unknown): LegalOutline => {
  const ids = new WeakMap<RichTextNode, string>();
  const used = new Map<string, number>();
  const headings: TableOfContentsHeading[] = [];

  const visit = (node: RichTextNode) => {
    if (node.type === "heading") {
      const title = richTextToPlainText(node);
      const base = legalSlug(title) || "section";
      const count = (used.get(base) ?? 0) + 1;
      used.set(base, count);
      const id = count === 1 ? base : `${base}-${count}`;
      ids.set(node, id);
      const level = node.attrs?.level === 3 ? 3 : 2;
      if (title && Number(node.attrs?.level ?? 2) <= 3) {
        headings.push({ id, level, title });
      }

      return;
    }

    for (const child of node.content ?? []) visit(child);
  };

  for (const node of (body as null | RichTextDocument)?.content ?? []) {
    visit(node);
  }

  return { headingId: node => ids.get(node), headings };
};
