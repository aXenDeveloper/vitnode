import type { RichTextNode } from "@vitnode/api/content/rich-text";
import type { LegalDiffBlock } from "@vitnode/api/lib/legal";

import { richTextToPlainText } from "@vitnode/api/content/rich-text";

import { legalSlug } from "./legal-outline";

/** One section of a legal text that changed, named by its heading. */
export interface LegalChangeSection {
  /** `new`: the whole section was added; `removed`: it was dropped; `updated`: something inside changed. */
  kind: "new" | "removed" | "updated";
  /** The changed blocks in order; removed ones are flagged so they can be struck through. */
  nodes: { id: string; node: RichTextNode; removed: boolean }[];
  title: string;
}

/** Level 1-2 headings open a section; deeper headings stay inside it. */
export const isLegalSectionHeading = (node: RichTextNode | undefined) =>
  node?.type === "heading" && Number(node.attrs?.level ?? 2) <= 2;

const nodeOf = (block: LegalDiffBlock): RichTextNode =>
  block.kind === "removed"
    ? block.before
    : block.kind === "unchanged"
      ? block.node
      : block.after;

/**
 * Groups a block diff into the sections that changed, so a reader sees
 * "Supporter membership · New" instead of a list of blocks. Changes before
 * the first heading fall under `introTitle`. Pure.
 */
export const groupLegalChanges = (
  blocks: readonly LegalDiffBlock[],
  introTitle: string,
): LegalChangeSection[] => {
  const sections: LegalChangeSection[] = [];
  let title = introTitle;
  let current: LegalChangeSection | null = null;

  // Blocks have no identity of their own and never reorder: position is the id.
  for (const [position, block] of blocks.entries()) {
    const node = nodeOf(block);
    if (isLegalSectionHeading(node)) {
      title = richTextToPlainText(node) || introTitle;
      if (block.kind === "unchanged") {
        current = null;
        continue;
      }
      if (block.kind === "changed") {
        // A renamed heading is a change on its own: show old and new.
        current = {
          kind: "updated",
          nodes: [
            {
              id: `block-${String(position)}-before`,
              node: block.before,
              removed: true,
            },
            {
              id: `block-${String(position)}`,
              node: block.after,
              removed: false,
            },
          ],
          title,
        };
      } else {
        current = {
          kind: block.kind === "added" ? "new" : "removed",
          nodes: [],
          title,
        };
      }
      sections.push(current);
      continue;
    }
    if (block.kind === "unchanged") continue;
    if (!current) {
      current = { kind: "updated", nodes: [], title };
      sections.push(current);
    }
    current.nodes.push({
      id: `block-${String(position)}`,
      node,
      removed: block.kind === "removed",
    });
  }

  return sections;
};

/** A stable anchor id for a section heading. */
export const legalSectionId = (title: string) => `legal-${legalSlug(title)}`;
