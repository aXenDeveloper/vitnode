import type { Context } from "hono";

import { z } from "zod";

import {
  findStaffPermissionCandidates,
  loadStaffPermissionsOfUsers,
} from "@/lib/check-staff-permission";
import { coreStaffPermissions } from "@/lib/core-staff-permissions";
import { buildNotificationType } from "@/lib/notifications/registry";
import { hasStaffPermission } from "@/lib/staff-permission";
import { staffPermissionArgs } from "@/lib/staff-permissions";

import type { WebhookDisabledReason } from "./const";

import { WEBHOOK_DISABLED_REASONS } from "./const";

const MAX_RECIPIENTS = 200;

const canManage = staffPermissionArgs(
  coreStaffPermissions.admin.webhooks.canManage,
);

/** Of `userIds`, the admins who may still manage webhooks. */
const filterWebhookManagers = async (
  c: Context,
  userIds: readonly number[],
): Promise<number[]> => {
  if (userIds.length === 0) return [];
  const sets = await loadStaffPermissionsOfUsers(c, {
    type: "admin",
    userIds,
  });

  return userIds.filter(id => {
    const set = sets.get(id);

    return set !== undefined && hasStaffPermission(set, canManage);
  });
};

/**
 * Sent to admins with `admin.webhooks.can_manage` when core turns an endpoint
 * off: it answered `410 Gone`, or kept failing.
 */
export const webhookDisabledNotification = buildNotificationType({
  id: "core.webhook_disabled",
  icon: "webhook-off",
  version: 1,
  schema: z.object({
    name: z.string().max(100),
    reason: z.enum(WEBHOOK_DISABLED_REASONS),
    webhookId: z.number().int(),
  }),
  category: "system",
  label: "core.notifications.types.webhook_disabled.label",
  description: "core.notifications.types.webhook_disabled.description",
  defaults: { email: "immediate", inApp: true },
  email: true,
  access: async ({ c, userIds }) => await filterWebhookManagers(c, userIds),
  present: ({ data, t }) => ({
    body: t(`core.notifications.types.webhook_disabled.body_${data.reason}`),
    target: `/admin/core/system/webhooks/${String(data.webhookId)}`,
    title: t("core.notifications.types.webhook_disabled.title", {
      name: data.name,
    }),
  }),
});

/** Tells every admin who manages webhooks that an endpoint was turned off. Never throws. */
export const notifyWebhookDisabled = async (
  c: Context,
  data: { name: string; reason: WebhookDisabledReason; webhookId: number },
): Promise<void> => {
  try {
    const candidates = await findStaffPermissionCandidates(c, {
      ...canManage,
      limit: MAX_RECIPIENTS,
      type: "admin",
    });
    const recipients = await filterWebhookManagers(c, candidates);
    if (recipients.length === 0) return;

    await c.get("notifications").publish({
      data,
      idempotencyKey: `webhook-disabled:${String(data.webhookId)}:${String(Date.now())}`,
      recipients,
      type: webhookDisabledNotification,
    });
  } catch (error) {
    await c
      .get("log")
      .error(
        `[Webhooks] The "webhook disabled" notification was not sent: ${error instanceof Error ? error.message : String(error)}`,
      );
  }
};
