import type { AdminNavPluginSource } from "@vitnode/core/lib/plugin";

import { TreeStructureIcon } from "@vitnode/core/icons/tree-structure";

import { forumContainers } from "@/content/forums";
import { manifest } from "@/manifest.gen";

export const forumForumsNav = {
  definition: forumContainers,
  icon: <TreeStructureIcon aria-hidden />,
};

export const adminNav = {
  pluginId: manifest.id,
  containers: [forumForumsNav],
} satisfies AdminNavPluginSource;
