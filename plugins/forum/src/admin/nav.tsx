import type { AdminNavPluginSource } from "@vitnode/core/lib/plugin";

import { TreeStructureIcon } from "@phosphor-icons/react/ssr";

import { forumContainers } from "@/content/forums";
import { manifest } from "@/manifest.gen";

export const forumForumsNav = {
  definition: forumContainers,
  icon: <TreeStructureIcon aria-hidden weight="duotone" />,
};

export const adminNav = {
  pluginId: manifest.id,
  containers: [forumForumsNav],
} satisfies AdminNavPluginSource;
