import type { Context } from "hono";

import { and, eq } from "drizzle-orm";
import { z } from "zod";

import { core_tags } from "../../../database/tags";
import {
  findStaffPermissionCandidates,
  loadStaffPermissionsOfUsers,
} from "../../../lib/check-staff-permission";
import { coreStaffPermissions } from "../../../lib/core-staff-permissions";
import { buildNotificationType } from "../../../lib/notifications/registry";
import { hasStaffPermission } from "../../../lib/staff-permission";

/** Admins one suggestion notifies at most. */
const RECIPIENT_LIMIT = 500;

const reviewPermission = coreStaffPermissions.admin.tags.canCreate;

/** Of `userIds`, the admins who may approve or reject a tag suggestion now. */
const tagReviewers = async (
  c: Context,
  userIds: readonly number[],
): Promise<number[]> => {
  const sets = await loadStaffPermissionsOfUsers(c, {
    type: "admin",
    userIds,
  });

  return userIds.filter(userId => {
    const set = sets.get(userId);

    return (
      set !== undefined &&
      hasStaffPermission(set, {
        module: reviewPermission.module,
        permission: reviewPermission.permission,
        plugin: reviewPermission.plugin,
      })
    );
  });
};

/**
 * Sent to the admins who may create tags when a member suggests one. Shown
 * only while the suggestion still waits: once it is approved, merged
 * into another or rejected, the item leaves the inbox.
 */
export const tagSuggestedNotification = buildNotificationType({
  id: "core.tag_suggested",
  icon: "tag",
  version: 1,
  schema: z.object({ label: z.string().max(80), tagId: z.number().int() }),
  category: "content",
  label: "core.notifications.types.tag_suggested.label",
  description: "core.notifications.types.tag_suggested.description",
  defaults: { email: "none", inApp: true },
  access: async ({ c, data, userIds }) => {
    if (userIds.length === 0) return [];
    const [waiting] = await c
      .get("db")
      .select({ id: core_tags.id })
      .from(core_tags)
      .where(and(eq(core_tags.id, data.tagId), eq(core_tags.status, "pending")))
      .limit(1);
    if (!waiting) return [];

    return await tagReviewers(c, userIds);
  },
  present: ({ data, t }) => ({
    target: "/admin/core/content/tags?status=pending",
    title: t("core.notifications.types.tag_suggested.title", {
      label: data.label,
    }),
  }),
});

/**
 * Tells the admins who may create tags that `tag` waits for them. Delivery
 * starts after the response; the suggester never hears about their own.
 * Server-only.
 */
export const notifyContentTagSuggested = async (
  c: Context,
  { tag, userId }: { tag: { id: number; label: string }; userId: number },
): Promise<void> => {
  const candidates = await findStaffPermissionCandidates(c, {
    limit: RECIPIENT_LIMIT,
    module: reviewPermission.module,
    permission: reviewPermission.permission,
    plugin: reviewPermission.plugin,
    type: "admin",
  });
  const recipients = await tagReviewers(
    c,
    candidates.filter(id => id !== userId),
  );
  if (recipients.length === 0) return;

  await c.get("notifications").publish({
    actorId: userId,
    allowSelf: false,
    data: { label: tag.label, tagId: tag.id },
    idempotencyKey: `tag_suggested:${tag.id}`,
    recipients,
    subject: { id: tag.id, type: "core.tag" },
    type: tagSuggestedNotification,
  });
};

/** Clears the admins' inbox items about a suggestion that stopped waiting. */
export const removeContentTagSuggestedNotifications = async (
  c: Context,
  tagId: number,
): Promise<void> => {
  await c.get("notifications").remove({
    subject: { id: tagId, type: "core.tag" },
    type: tagSuggestedNotification.id,
  });
};
