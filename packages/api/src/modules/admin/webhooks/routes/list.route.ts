import { z } from "@hono/zod-openapi";
import { asc } from "drizzle-orm";

import { buildRoute } from "@/builders";
import { core_webhooks } from "@/database/webhooks";
import { coreStaffPermissions } from "@/lib/core-staff-permissions";

import {
  findWebhookRow,
  toAdminWebhook,
  webhookEventCatalog,
} from "../lib/webhook-rows";
import {
  adminWebhookSchema,
  errorSchema,
  idParams,
  json,
  webhookEventGroupSchema,
} from "../webhooks.schema";

export const listWebhooksAdminRoute = buildRoute({
  adminStaffPermission: coreStaffPermissions.admin.webhooks.canView,
  route: {
    method: "get",
    path: "/",
    description:
      "Every outgoing webhook endpoint, oldest first, with its health (Admin only). Secrets are never returned",
    responses: {
      200: json(
        z.object({ webhooks: z.array(adminWebhookSchema) }),
        "Webhook endpoints",
      ),
      403: { description: "Access Denied" },
    },
  },
  handler: async c => {
    const rows = await c
      .get("db")
      .select()
      .from(core_webhooks)
      .orderBy(asc(core_webhooks.id));

    return c.json({ webhooks: rows.map(toAdminWebhook) }, 200);
  },
});

export const listWebhookEventsAdminRoute = buildRoute({
  adminStaffPermission: coreStaffPermissions.admin.webhooks.canView,
  route: {
    method: "get",
    path: "/events",
    description:
      "The events plugins offer to webhooks, grouped by plugin, with the translation key of each picker line and the payload fields removed without personal data (Admin only)",
    responses: {
      200: json(
        z.object({ groups: z.array(webhookEventGroupSchema) }),
        "Webhook events by plugin",
      ),
      403: { description: "Access Denied" },
    },
  },
  handler: c => {
    const groups = new Map<
      string,
      z.infer<typeof webhookEventGroupSchema>["events"]
    >();
    for (const { pluginId, ...event } of webhookEventCatalog(c)) {
      const events = groups.get(pluginId);
      if (events) events.push(event);
      else groups.set(pluginId, [event]);
    }

    return c.json(
      {
        groups: [...groups].map(([pluginId, events]) => ({ events, pluginId })),
      },
      200,
    );
  },
});

export const showWebhookAdminRoute = buildRoute({
  adminStaffPermission: coreStaffPermissions.admin.webhooks.canView,
  route: {
    method: "get",
    path: "/{id}",
    description: "One webhook endpoint, without its secrets (Admin only)",
    request: { params: idParams },
    responses: {
      200: json(adminWebhookSchema, "Webhook endpoint"),
      403: { description: "Access Denied" },
      404: json(errorSchema, "Webhook not found"),
    },
  },
  handler: async c => {
    const { id } = c.req.valid("param");
    const row = await findWebhookRow(c, id);
    if (!row) return c.json({ error: "not_found" }, 404);

    return c.json(toAdminWebhook(row), 200);
  },
});
