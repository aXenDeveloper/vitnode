import type { LegalDiffBlock } from "@vitnode/api/lib/legal";

import { cn } from "cn";
import { useTranslations } from "use-intl";

import type { RichTextNode } from "@/components/rich-text";

import { RichTextContent } from "@/components/rich-text";

import type { LegalChangeSection } from "./legal-change-sections";

import { isLegalSectionHeading, legalSectionId } from "./legal-change-sections";

/** Editor headings are page-sized; in a reading column they step down. */
const TEXT =
  "leading-relaxed [&_h2]:mt-6! [&_h2]:mb-2! [&_h2]:text-lg! [&_h2]:leading-snug! [&_h2]:font-semibold! [&_h2]:tracking-normal! [&_h3]:text-base! [&_h3]:font-semibold!";

const KIND_CLASS = {
  new: "bg-success/10 text-success",
  removed: "bg-destructive/10 text-destructive",
  updated: "bg-primary/10 text-primary",
} as const;

/** "New", "Updated" or "Removed", as text (never color alone). */
export const LegalChangeBadge = ({
  kind,
}: {
  kind: LegalChangeSection["kind"];
}) => {
  const t = useTranslations("core.legal.change");

  return (
    <span
      className={cn(
        "inline-flex h-5 shrink-0 items-center rounded-full px-2 text-xs font-medium",
        KIND_CLASS[kind],
      )}
    >
      {t(kind)}
    </span>
  );
};

const Node = ({ node }: { node: RichTextNode }) => (
  <RichTextContent
    className={TEXT}
    content={{ content: [node], type: "doc" }}
    zoomImages={false}
  />
);

/** A section's changed text: new and edited text as written, removed text struck through. */
export const LegalChangeSectionBody = ({
  section,
}: {
  section: LegalChangeSection;
}) => (
  <div className="flex flex-col gap-3">
    {section.nodes.map(({ id, node, removed }) =>
      removed ? (
        <del className="text-muted-foreground decoration-1" key={id}>
          <Node node={node} />
        </del>
      ) : (
        <div key={id}>
          <Node node={node} />
        </div>
      ),
    )}
  </div>
);

/**
 * The full new text in reading order. Runs of new and edited blocks share one
 * quiet accent bar (marked with `<ins>`); removed blocks are left out, since
 * this is the text being accepted. Section headings get anchor ids.
 */
export const LegalMarkedDocument = ({
  blocks,
  className,
}: {
  blocks: readonly LegalDiffBlock[];
  className?: string;
}) => {
  // Blocks have no identity of their own and never reorder, so a block's
  // position is its id.
  const groups: {
    id: string;
    marked: boolean;
    nodes: { id: string; node: RichTextNode }[];
  }[] = [];
  blocks.forEach((block, position) => {
    if (block.kind === "removed") return;
    const node = block.kind === "unchanged" ? block.node : block.after;
    const marked = block.kind !== "unchanged";
    const entry = { id: `block-${String(position)}`, node };
    const last = groups.at(-1);
    if (last?.marked === marked) last.nodes.push(entry);
    else
      groups.push({ id: `group-${String(position)}`, marked, nodes: [entry] });
  });

  return (
    <div className={cn("flex flex-col", className)}>
      {groups.map(group => {
        const nodes = group.nodes.map(({ id, node }) => (
          <div
            id={
              isLegalSectionHeading(node)
                ? legalSectionId(
                    (node.content ?? [])
                      .map(child => child.text ?? "")
                      .join(""),
                  )
                : undefined
            }
            key={id}
          >
            <Node node={node} />
          </div>
        ));

        return group.marked ? (
          <ins
            className="border-primary/60 bg-primary/[0.04] my-1 -ms-4 block rounded-e-md border-s-2 py-1 ps-3.5 pe-2 no-underline"
            key={group.id}
          >
            {nodes}
          </ins>
        ) : (
          <div key={group.id}>{nodes}</div>
        );
      })}
    </div>
  );
};
