import type { AdminNavPluginSource } from "@vitnode/core/lib/plugin";

import { ChatsIcon, TreeStructureIcon } from "@phosphor-icons/react/ssr";

import { forumReport } from "@/analytics";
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
    reports: [
      {
        ...forumReport,
        contentTypes: [topicContentType],
        icon: <ChatsIcon aria-hidden weight="duotone" />,
      },
    ],
  },
  containers: [forumForumsNav],
} satisfies AdminNavPluginSource;
