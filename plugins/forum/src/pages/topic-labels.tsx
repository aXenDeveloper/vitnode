import { useQuery } from "@tanstack/react-query";
import { Badge } from "@vitnode/core/components/ui/badge";
import { LockIcon, PinIcon } from "lucide-react";
import { useTranslations } from "use-intl";

import { topicPinnedQueryOptions } from "./forum-queries";

/**
 * The topic's state over its title: pinned to the top of its forum, closed to
 * new comments. Nothing for an open, unpinned topic. The pin follows the
 * actions menu's optimistic update, so it changes with the click.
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

  return (
    <div className="flex flex-wrap gap-1.5">
      {pinned ? (
        <Badge variant="secondary">
          <PinIcon aria-hidden="true" />
          {t("pinned_badge")}
        </Badge>
      ) : null}
      {closed ? (
        <Badge variant="secondary">
          <LockIcon aria-hidden="true" />
          {t("closed_badge")}
        </Badge>
      ) : null}
    </div>
  );
};
