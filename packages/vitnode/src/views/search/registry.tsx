import { ChatIcon, ChatsIcon, FileTextIcon } from "@phosphor-icons/react/ssr";
import { featureItemType } from "@vitnode/api/features/plugin-id";
import { useTranslations } from "use-intl";

import type { NavigationIcon } from "@/lib/navigation";

import { appFeatures } from "@/lib/app-features";
import { navigationIconOf } from "@/lib/navigation-icons";

export type SearchTypeLabelKey =
  | "types.blog_comment"
  | "types.blog_post"
  | "types.comment"
  | "types.forum_comment"
  | "types.forum_topic"
  | "types.unknown";

export type SearchActivityKey = "activity.commented" | "activity.posted_in";

export interface SearchTypeRenderer {
  activityKey?: SearchActivityKey;
  icon: NavigationIcon;
  /** What the type is called when that is not one of core's messages. */
  label?: string;
  labelKey: SearchTypeLabelKey;
}

// Add an entry here to give a content type its own icon and label in the feed.
// A type without an entry falls back to the generic renderer, so a plugin that
// indexes a new type never breaks the feed.
const renderers: Record<string, SearchTypeRenderer> = {
  "blog.comment": {
    activityKey: "activity.commented",
    icon: ChatIcon,
    labelKey: "types.blog_comment",
  },
  "blog.post": { icon: FileTextIcon, labelKey: "types.blog_post" },
  "forum.comment": {
    activityKey: "activity.commented",
    icon: ChatIcon,
    labelKey: "types.forum_comment",
  },
  "forum.topic": {
    activityKey: "activity.posted_in",
    icon: ChatsIcon,
    labelKey: "types.forum_topic",
  },
};

const fallback: SearchTypeRenderer = {
  icon: FileTextIcon,
  labelKey: "types.unknown",
};

const threadReply: SearchTypeRenderer = {
  activityKey: "activity.commented",
  icon: ChatIcon,
  labelKey: "types.comment",
};

const featureRenderers = (): [string, SearchTypeRenderer][] =>
  appFeatures().flatMap(({ icon, name, searchTitles }) =>
    Object.entries(searchTitles).map(([table, label]) => [
      featureItemType(name, table),
      {
        ...fallback,
        icon: navigationIconOf(icon) ?? fallback.icon,
        label,
      },
    ]),
  );

export const getSearchTypeRenderer = (
  itemType: string,
  metadata?: Record<string, unknown>,
): SearchTypeRenderer =>
  renderers[itemType] ??
  featureRenderers().find(([type]) => type === itemType)?.[1] ??
  (metadata?.thread === true ? threadReply : fallback);

/** Names a type the way people read it. Needs the `core.search` messages. */
export const useSearchTypeLabel = () => {
  const t = useTranslations("core.search");

  return ({ label, labelKey }: SearchTypeRenderer): string =>
    label ?? t(labelKey);
};

/** Every type the search can be narrowed to. */
export const searchTypeKeys = (): string[] => [
  ...Object.keys(renderers),
  ...featureRenderers().map(([type]) => type),
];
