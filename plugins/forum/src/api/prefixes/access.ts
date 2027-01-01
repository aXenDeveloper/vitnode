import type { ContentRecordContainer } from "@vitnode/api/content/server";
import type { Context } from "hono";

import { CONTENT_PERMISSIONS } from "@vitnode/api/content";
import { canModerateContent } from "@vitnode/api/content/server";
import { loadUserRoles } from "@vitnode/api/lib/user-roles";

import { topicContentType } from "@/content/topic";
import { manifest } from "@/manifest.gen";

/** Whether the viewer moderates topics in this forum: the `can_edit` grant. */
export const canEditTopicsIn = async (
  c: Context,
  container: ContentRecordContainer | null,
): Promise<boolean> =>
  await canModerateContent(c, {
    container,
    definition: topicContentType,
    permission: CONTENT_PERMISSIONS.edit,
    pluginId: manifest.id,
  });

/**
 * Which of `prefixes` the viewer's roles let them choose. Moderators of a
 * forum may choose every one it offers; see {@link canEditTopicsIn}.
 */
export const prefixesForRoles = async <
  TPrefix extends { roleIds: null | number[] },
>(
  c: Context,
  prefixes: readonly TPrefix[],
): Promise<TPrefix[]> => {
  if (prefixes.every(prefix => prefix.roleIds === null)) return [...prefixes];
  const user = c.get("user");
  const roles = user ? await loadUserRoles(c, user) : [];
  if (roles.some(role => role.root)) return [...prefixes];
  const own = new Set(roles.map(role => role.id));

  return prefixes.filter(
    ({ roleIds }) => roleIds === null || roleIds.some(id => own.has(id)),
  );
};
