import type { AdminNavPluginSource } from "@vitnode/core/lib/plugin";

import { ChatsIcon, TreeStructureIcon } from "@phosphor-icons/react/ssr";

import { commentContentType } from "@/content/comment";
import { forumContainers } from "@/content/forums";
import { topicContentType } from "@/content/topic";
import { manifest } from "@/manifest.gen";

export const forumForumsNav = {
  definition: forumContainers,
  icon: <TreeStructureIcon aria-hidden weight="duotone" />,
};

export const adminNav = {
  pluginId: manifest.id,
  analytics: {
    contentTypes: [topicContentType, commentContentType],
    report: {
      contentType: topicContentType,
      icon: <ChatsIcon aria-hidden weight="duotone" />,
      id: "forum",
    },
  },
  containers: [forumForumsNav],
} satisfies AdminNavPluginSource;
