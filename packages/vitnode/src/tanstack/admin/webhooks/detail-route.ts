import { notFound } from "@tanstack/react-router";

import type { PluginRouteTranslator } from "@/routing";

import { ADMIN_WEBHOOK_PERMISSIONS } from "@/views/admin/views/core/shared/admin-permissions";
import {
  adminWebhookEventsQueryOptions,
  adminWebhookQueryOptions,
} from "@/views/admin/views/core/webhooks/webhooks-query";

import type { AdminScreenContext } from "../screen";

import { adminIdentityOf } from "../identity";
import { requireAdminPermission } from "../screen";

const MAX_WEBHOOK_ID = 2_147_483_647;

/** The `$id` segment as a webhook id, or `null` when it cannot be one. */
export const normalizeAdminWebhookId = (raw: unknown): null | number => {
  if (typeof raw !== "string" || !/^[1-9]\d*$/.test(raw)) return null;
  const id = Number(raw);

  return id <= MAX_WEBHOOK_ID ? id : null;
};

export interface AdminWebhookRouteData {
  id: number;
  title: string;
}

export const loadAdminWebhookRoute = async ({
  adminAccess,
  id: raw,
  queryClient,
  t,
}: AdminScreenContext & {
  /** The `$id` segment, exactly as it was typed. */
  id: string;
  t: PluginRouteTranslator;
}): Promise<AdminWebhookRouteData> => {
  requireAdminPermission(adminAccess, ADMIN_WEBHOOK_PERMISSIONS.view);

  const id = normalizeAdminWebhookId(raw);
  if (id === null) {
    // TanStack Router's own control-flow signal.
    // oxlint-disable-next-line typescript/only-throw-error
    throw notFound();
  }
  const adminUserId = adminIdentityOf(adminAccess);

  const [webhook] = await Promise.all([
    queryClient
      .query({
        ...adminWebhookQueryOptions(adminUserId, id),
        staleTime: "static",
      })
      .catch(() => null),
    queryClient.query({
      ...adminWebhookEventsQueryOptions(adminUserId),
      staleTime: "static",
    }),
  ]);
  if (!webhook) {
    // oxlint-disable-next-line typescript/only-throw-error
    throw notFound();
  }

  return { id, title: `${webhook.name} - ${t("admin.webhooks.title")}` };
};
