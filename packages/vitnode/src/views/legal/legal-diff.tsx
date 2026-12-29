import type { LegalDiffBlock } from "@vitnode/api/lib/legal";

import { legalDiffStats } from "@vitnode/api/lib/legal";
import { cn } from "cn";
import { useTranslations } from "use-intl";

import type { RichTextNode } from "@/components/rich-text";

import { RichTextContent } from "@/components/rich-text";

const Block = ({ node }: { node: RichTextNode }) => (
  <RichTextContent
    className="min-w-0 leading-relaxed wrap-anywhere"
    content={{ content: [node], type: "doc" }}
    zoomImages={false}
  />
);

const Marked = ({
  kind,
  node,
}: {
  kind: "added" | "removed";
  node: RichTextNode;
}) => {
  const t = useTranslations("core.legal.diff");
  const Tag = kind === "added" ? "ins" : "del";

  return (
    <Tag
      className={cn(
        "flex flex-col gap-1 border-s-4 px-4 py-2 no-underline print:break-inside-avoid",
        kind === "added"
          ? "border-success bg-success/5"
          : "border-destructive bg-destructive/5 [&_.tiptap]:line-through",
      )}
    >
      <span className="text-muted-foreground text-xs font-semibold tracking-wide uppercase">
        {t(kind)}
      </span>
      <Block node={node} />
    </Tag>
  );
};

/**
 * A block-level comparison of two published versions: additions, removals and
 * edits are labelled in text (never color alone) and use `<ins>`/`<del>`.
 * Rendered from document nodes - the diff never produces HTML.
 */
export const LegalDiff = ({
  blocks,
  showUnchanged = true,
}: {
  blocks: readonly LegalDiffBlock[];
  showUnchanged?: boolean;
}) => {
  const t = useTranslations("core.legal.diff");
  const stats = legalDiffStats(blocks);
  const hasChanges = stats.added + stats.changed + stats.removed > 0;
  // Blocks have no identity of their own and the list never reorders, so a
  // block's position is its id.
  const rows = blocks.map((block, position) => ({
    block,
    id: `${block.kind}-${String(position)}`,
  }));

  return (
    <div className="flex flex-col gap-4">
      <p
        className="text-muted-foreground text-sm leading-relaxed"
        role="status"
      >
        {hasChanges ? t("stats", stats) : t("no_changes")}
      </p>
      <ol className="flex flex-col gap-3">
        {rows.map(({ block, id }) => {
          if (block.kind === "unchanged") {
            if (!showUnchanged) return null;

            return (
              <li className="px-4 py-1" key={id}>
                <Block node={block.node} />
              </li>
            );
          }

          if (block.kind === "changed") {
            return (
              <li className="flex flex-col gap-2" key={id}>
                <span className="text-sm font-semibold">{t("changed")}</span>
                <Marked kind="removed" node={block.before} />
                <Marked kind="added" node={block.after} />
              </li>
            );
          }

          return (
            <li key={id}>
              <Marked
                kind={block.kind}
                node={block.kind === "added" ? block.after : block.before}
              />
            </li>
          );
        })}
      </ol>
    </div>
  );
};
