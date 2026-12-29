import { LockIcon, PushPinIcon } from "@phosphor-icons/react/ssr";
import { useQuery } from "@tanstack/react-query";
import { Badge } from "@vitnode/core/components/ui/badge";
import { useTranslations } from "use-intl";

import { topicPinnedQueryOptions } from "./forum-queries";

/**
 * The topic's state as marks before its title: a pin badge when it is pinned
 * to the top of its forum, a lock when it is closed to new comments. Nothing
 * for an open, unpinned topic. The pin follows the actions menu's optimistic
 * update, so it changes with the click.
 */
export const TopicLabels = ({
  closed,
  topicId,
}: {
  closed: boolean;
  topicId: number;
}) => {
  const t = useTranslations("@vitnode/forum.topics.detail");
  const { data: pinned } = useQuery(topicPinnedQueryOptions(topicId));
  if (!pinned && !closed) return null;

  // As tall as the title's first line, in its size, so the marks centre on
  // that line at every breakpoint.
  return (
    <span className="flex h-lh shrink-0 items-center gap-2 text-2xl leading-tight sm:text-3xl md:text-4xl">
      {pinned ? (
        <Badge
          className="size-6 p-0 sm:size-7 md:size-8 [&>svg]:size-3.5! sm:[&>svg]:size-4! md:[&>svg]:size-4.5!"
          title={t("pinned_badge")}
        >
          <PushPinIcon aria-hidden="true" weight="duotone" />
          <span className="sr-only">{t("pinned_badge")}</span>
        </Badge>
      ) : null}
      {closed ? (
        <span className="text-muted-foreground flex" title={t("closed_badge")}>
          <LockIcon
            aria-hidden="true"
            className="size-5 sm:size-6 md:size-7"
            weight="duotone"
          />
          <span className="sr-only">{t("closed_badge")}</span>
        </span>
      ) : null}
    </span>
  );
};
