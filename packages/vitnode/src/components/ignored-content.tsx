import { useQuery } from "@tanstack/react-query";
import { EyeOffIcon } from "lucide-react";
import React from "react";
import { useTranslations } from "use-intl";

import { useSessionQuery } from "@/tanstack/auth/session-query";
import { userBlockIdsQueryOptions } from "@/views/blocks/blocks-query";

/**
 * Collapses a post or comment body to one "Show" line when the signed-in
 * member ignores or blocks its author. Renders `children` unchanged for
 * guests and until the block list has loaded in the browser, so the server
 * render and the page cache never depend on the viewer. Needs the
 * `core.global` messages, which every page loads.
 *
 * @example
 * ```tsx
 * import { IgnoredContent } from "@vitnode/core/components/ignored-content";
 *
 * <IgnoredContent authorId={comment.author?.id}>
 *   <RichTextContent content={comment.body} />
 * </IgnoredContent>;
 * ```
 */
export const IgnoredContent = ({
  authorId,
  children,
}: {
  /** The author's user id; `null` or `undefined` (a deleted account, a guest) never collapses. */
  authorId: null | number | undefined;
  children: React.ReactNode;
}) => {
  const t = useTranslations("core.global.blocks");
  const { data: session } = useSessionQuery();
  const viewerId = session?.user?.id ?? null;
  const { data } = useQuery(userBlockIdsQueryOptions({ viewerId }));
  const [revealed, setRevealed] = React.useState(false);

  if (
    revealed ||
    authorId === null ||
    authorId === undefined ||
    !data?.ignored.has(authorId)
  ) {
    return <>{children}</>;
  }

  return (
    <p
      className="text-muted-foreground flex flex-wrap items-center gap-x-2 text-base leading-relaxed"
      data-slot="ignored-content"
    >
      <EyeOffIcon aria-hidden="true" className="size-4 shrink-0" />
      <span>{t("collapsed")}</span>
      <button
        className="text-foreground focus-visible:ring-ring/50 rounded-sm font-medium underline-offset-4 outline-none hover:underline focus-visible:ring-3"
        onClick={() => {
          setRevealed(true);
        }}
        type="button"
      >
        {t("show")}
      </button>
    </p>
  );
};
