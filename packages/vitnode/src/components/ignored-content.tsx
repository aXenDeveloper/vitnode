import type { UserBlockLevel } from "@vitnode/api/lib/user-blocks/const";

import {
  ArrowsInLineVerticalIcon,
  CaretUpDownIcon,
} from "@phosphor-icons/react/ssr";
import { cn } from "cn";
import React from "react";
import { useTranslations } from "use-intl";

import { ActionSwapIcon, ActionSwapText } from "@/components/ui/action-swap";
import { Button } from "@/components/ui/button";
import {
  USER_BLOCK_LEVEL_ICON,
  useUserBlockLevel,
} from "@/views/blocks/use-user-block-level";

/** The level's icon and "Content from a member you ignore/blocked." */
export const UserBlockLevelLabel = ({
  className,
  level,
}: {
  className?: string;
  level: UserBlockLevel;
}) => {
  const t = useTranslations("core.global.blocks");
  const Icon = USER_BLOCK_LEVEL_ICON[level];

  return (
    <span className={cn("flex min-w-0 items-center gap-2", className)}>
      <Icon aria-hidden="true" className="size-4 shrink-0" weight="duotone" />
      <span className="text-pretty">{t(`collapsed.${level}`)}</span>
    </span>
  );
};

const IgnoredNotice = ({
  className,
  expanded,
  level,
  onToggle,
}: {
  className?: string;
  expanded: boolean;
  level: UserBlockLevel;
  onToggle: () => void;
}) => {
  const t = useTranslations("core.global.blocks");

  return (
    <div
      className={cn(
        "text-muted-foreground flex min-h-10 items-center justify-between gap-3 text-sm leading-relaxed",
        className,
      )}
      data-slot="ignored-notice"
    >
      <p className="min-w-0">
        <UserBlockLevelLabel level={level} />
      </p>
      <Button
        aria-expanded={expanded}
        className="text-muted-foreground shrink-0"
        onClick={onToggle}
        size="sm"
        variant="ghost"
      >
        <ActionSwapIcon value={expanded ? "hide" : "show"}>
          {expanded ? (
            <ArrowsInLineVerticalIcon aria-hidden weight="duotone" />
          ) : (
            <CaretUpDownIcon aria-hidden weight="duotone" />
          )}
        </ActionSwapIcon>
        <ActionSwapText value={expanded ? "hide" : "show"}>
          {expanded ? t("hide") : t("show")}
        </ActionSwapText>
      </Button>
    </div>
  );
};

/**
 * Collapses a post or comment - its text and its actions, whatever is
 * passed as `children` - to one notice with **Show** when the signed-in
 * member ignores or blocks its author. **Hide** folds it again. A signed-in
 * render collapses on the server: `loadMainShell` loads the member's lists
 * with the session. A shared render (prerender, page cache) has no session,
 * so it renders `children` and collapses once the browser has the lists.
 * Guests and a missing author never collapse. Needs the `core.global`
 * messages, which every page loads.
 *
 * @example
 * ```tsx
 * import { IgnoredContent } from "@vitnode/core/components/ignored-content";
 *
 * <IgnoredContent authorId={comment.author?.id}>
 *   <RichTextContent content={comment.body} />
 *   <ReactionBar target={target} />
 * </IgnoredContent>;
 * ```
 */
export const IgnoredContent = ({
  authorId,
  children,
  className,
}: {
  /** The author's user id; `null` or `undefined` (a deleted account, a guest) never collapses. */
  authorId: null | number | undefined;
  children: React.ReactNode;
  /** Classes for the notice. */
  className?: string;
}) => {
  const level = useUserBlockLevel(authorId);
  const [revealed, setRevealed] = React.useState(false);

  if (!level) return <>{children}</>;

  return (
    <>
      <IgnoredNotice
        className={className}
        expanded={revealed}
        level={level}
        onToggle={() => {
          setRevealed(!revealed);
        }}
      />
      {revealed ? children : null}
    </>
  );
};
