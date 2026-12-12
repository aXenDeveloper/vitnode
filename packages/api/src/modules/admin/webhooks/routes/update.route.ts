import { z } from "@hono/zod-openapi";
import { eq } from "drizzle-orm";

import { buildRoute } from "@/builders";
import { core_webhooks } from "@/database/webhooks";
import { webhookDeletedEvent, webhookUpdatedEvent } from "@/events/webhooks";
import { auditDiff } from "@/lib/audit/diff";
import { writeAuditLog } from "@/lib/audit/write";
import { coreStaffPermissions } from "@/lib/core-staff-permissions";
import { forgetWebhookSubscriptions } from "@/lib/webhooks/subscriptions";
import { webhookUrlHost } from "@/lib/webhooks/url";

import { findWebhookRow, validateWebhookBody } from "../lib/webhook-rows";
import {
  errorSchema,
  idParams,
  json,
  webhookBody,
  webhookUrlErrorSchema,
} from "../webhooks.schema";

export const updateWebhookAdminRoute = buildRoute({
  adminStaffPermission: coreStaffPermissions.admin.webhooks.canManage,
  route: {
    method: "patch",
    path: "/{id}",
    description:
      "Edit a webhook endpoint (Admin only). Turning a disabled endpoint back on clears its failure streak; deliveries already failed stay failed",
    request: {
      params: idParams,
      body: {
        required: true,
        content: { "application/json": { schema: webhookBody } },
      },
    },
    responses: {
      200: json(z.object({ id: z.number().int() }), "Webhook updated"),
      400: json(webhookUrlErrorSchema, "The URL or an event is not accepted"),
      403: { description: "Access Denied" },
      404: json(errorSchema, "Webhook not found"),
    },
  },
  handler: async c => {
    const { id } = c.req.valid("param");
    const body = c.req.valid("json");
    const row = await findWebhookRow(c, id);
    if (!row) return c.json({ error: "not_found" }, 404);

    const invalid = await validateWebhookBody(c, body);
    if (invalid) return c.json({ error: invalid }, 400);

    const events = [...new Set(body.events)];
    const reEnabled = body.enabled && !row.enabled;
    await c.get("db").transaction(async tx => {
      await tx
        .update(core_webhooks)
        .set({
          enabled: body.enabled,
          events,
          includePersonalData: body.includePersonalData,
          name: body.name,
          url: body.url,
          ...(body.enabled
            ? { disabledReason: null }
            : { disabledReason: row.enabled ? null : row.disabledReason }),
          ...(reEnabled ? { consecutiveFailures: 0, failingSince: null } : {}),
        })
        .where(eq(core_webhooks.id, id));
      const changes = auditDiff({
        after: {
          enabled: body.enabled,
          events: events.join(", "),
          host: webhookUrlHost(body.url),
          includePersonalData: body.includePersonalData,
          name: body.name,
        },
        before: {
          enabled: row.enabled,
          events: row.events.join(", "),
          host: webhookUrlHost(row.url),
          includePersonalData: row.includePersonalData,
          name: row.name,
        },
      });
      await writeAuditLog(
        c,
        {
          action: "webhook.updated",
          ...(changes ? { changes } : {}),
          target: { id, label: body.name, type: "webhook" },
        },
        tx,
      );
    });

    await forgetWebhookSubscriptions(c);
    await c
      .get("events")
      .emit(webhookUpdatedEvent, { secretRotated: false, webhookId: id });

    return c.json({ id }, 200);
  },
});

export const deleteWebhookAdminRoute = buildRoute({
  adminStaffPermission: coreStaffPermissions.admin.webhooks.canManage,
  route: {
    method: "delete",
    path: "/{id}",
    description:
      "Delete a webhook endpoint and its delivery log (Admin only). Pending deliveries are dropped",
    request: { params: idParams },
    responses: {
      200: { description: "Webhook deleted" },
      403: { description: "Access Denied" },
      404: json(errorSchema, "Webhook not found"),
    },
  },
  handler: async c => {
    const { id } = c.req.valid("param");
    const row = await findWebhookRow(c, id);
    if (!row) return c.json({ error: "not_found" }, 404);

    await c.get("db").transaction(async tx => {
      await tx.delete(core_webhooks).where(eq(core_webhooks.id, id));
      await writeAuditLog(
        c,
        {
          action: "webhook.deleted",
          metadata: { host: webhookUrlHost(row.url) },
          target: { id, label: row.name, type: "webhook" },
        },
        tx,
      );
    });

    await forgetWebhookSubscriptions(c);
    await c.get("events").emit(webhookDeletedEvent, { webhookId: id });

    return c.body(null, 200);
  },
});
