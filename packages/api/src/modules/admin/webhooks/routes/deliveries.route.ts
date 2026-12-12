import { z } from "@hono/zod-openapi";
import { and, desc, eq, lt, or } from "drizzle-orm";

import { buildRoute } from "@/builders";
import { core_webhook_deliveries, core_webhooks } from "@/database/webhooks";
import { writeAuditLog } from "@/lib/audit/write";
import { coreStaffPermissions } from "@/lib/core-staff-permissions";
import { deliverWebhooksAfterResponse } from "@/lib/webhooks/dispatch";
import { webhookDeliverTask } from "@/modules/webhooks/tasks/deliver.task";

import { findWebhookRow } from "../lib/webhook-rows";
import {
  adminWebhookDeliverySchema,
  deliveriesQuery,
  deliveryIdParams,
  errorSchema,
  idParams,
  json,
} from "../webhooks.schema";

const PAGE_SIZE = 25;

export const listWebhookDeliveriesAdminRoute = buildRoute({
  adminStaffPermission: coreStaffPermissions.admin.webhooks.canView,
  route: {
    method: "get",
    path: "/{id}/deliveries",
    description:
      "One endpoint's deliveries of the last 30 days, newest first, 25 per page, with the body sent and the start of the last response (Admin only)",
    request: { params: idParams, query: deliveriesQuery },
    responses: {
      200: json(
        z.object({
          deliveries: z.array(adminWebhookDeliverySchema),
          nextCursor: z.string().nullable(),
        }),
        "Deliveries",
      ),
      403: { description: "Access Denied" },
      404: json(errorSchema, "Webhook not found"),
    },
  },
  handler: async c => {
    const { id } = c.req.valid("param");
    const { cursor, status } = c.req.valid("query");
    const db = c.get("db");
    const webhook = await findWebhookRow(c, id);
    if (!webhook) return c.json({ error: "not_found" }, 404);

    const [after] = cursor
      ? await db
          .select({
            createdAt: core_webhook_deliveries.createdAt,
            id: core_webhook_deliveries.id,
          })
          .from(core_webhook_deliveries)
          .where(
            and(
              eq(core_webhook_deliveries.id, cursor),
              eq(core_webhook_deliveries.webhookId, id),
            ),
          )
          .limit(1)
      : [];
    const rows = await db
      .select()
      .from(core_webhook_deliveries)
      .where(
        and(
          eq(core_webhook_deliveries.webhookId, id),
          status ? eq(core_webhook_deliveries.status, status) : undefined,
          after
            ? or(
                lt(core_webhook_deliveries.createdAt, after.createdAt),
                and(
                  eq(core_webhook_deliveries.createdAt, after.createdAt),
                  lt(core_webhook_deliveries.id, after.id),
                ),
              )
            : undefined,
        ),
      )
      .orderBy(
        desc(core_webhook_deliveries.createdAt),
        desc(core_webhook_deliveries.id),
      )
      .limit(PAGE_SIZE + 1);
    const page = rows.slice(0, PAGE_SIZE);

    return c.json(
      {
        deliveries: page.map(row => ({
          attempts: row.attempts,
          body: row.body,
          completedAt: row.completedAt,
          createdAt: row.createdAt,
          durationMs: row.durationMs,
          error: row.error,
          eventId: row.eventId,
          eventName: row.eventName,
          id: row.id,
          lastAttemptAt: row.lastAttemptAt,
          responseBody: row.responseBody,
          responseStatus: row.responseStatus,
          status: row.status,
        })),
        nextCursor: rows.length > PAGE_SIZE ? (page.at(-1)?.id ?? null) : null,
      },
      200,
    );
  },
});

export const redeliverWebhookAdminRoute = buildRoute({
  adminStaffPermission: coreStaffPermissions.admin.webhooks.canManage,
  route: {
    method: "post",
    path: "/deliveries/{id}/redeliver",
    description:
      "Send a finished delivery again: the same body and `webhook-id`, a new timestamp and signature, and a fresh retry schedule (Admin only)",
    request: { params: deliveryIdParams },
    responses: {
      200: json(z.object({ id: z.string() }), "Redelivery queued"),
      403: { description: "Access Denied" },
      404: json(errorSchema, "Delivery not found"),
      409: json(
        errorSchema,
        "The delivery is still being retried (`pending`) or its endpoint is off (`endpoint_disabled`)",
      ),
    },
  },
  handler: async c => {
    const { id } = c.req.valid("param");
    const db = c.get("db");
    const [row] = await db
      .select({
        enabled: core_webhooks.enabled,
        eventName: core_webhook_deliveries.eventName,
        name: core_webhooks.name,
        status: core_webhook_deliveries.status,
        webhookId: core_webhook_deliveries.webhookId,
      })
      .from(core_webhook_deliveries)
      .innerJoin(
        core_webhooks,
        eq(core_webhooks.id, core_webhook_deliveries.webhookId),
      )
      .where(eq(core_webhook_deliveries.id, id))
      .limit(1);
    if (!row) return c.json({ error: "not_found" }, 404);
    if (row.status === "pending") return c.json({ error: "pending" }, 409);
    if (!row.enabled) return c.json({ error: "endpoint_disabled" }, 409);

    await db
      .update(core_webhook_deliveries)
      .set({
        attempts: 0,
        completedAt: null,
        durationMs: null,
        error: null,
        responseBody: null,
        responseStatus: null,
        status: "pending",
      })
      .where(eq(core_webhook_deliveries.id, id));
    await writeAuditLog(c, {
      action: "webhook.redelivered",
      metadata: { deliveryId: id, event: row.eventName },
      target: { id: row.webhookId, label: row.name, type: "webhook" },
    });
    const queued = await c
      .get("queue")
      .dispatch(
        webhookDeliverTask,
        { deliveryId: id },
        { dedupeKey: `webhook-delivery:${id}` },
      );
    deliverWebhooksAfterResponse(c, queued.id === null ? [] : [queued.id]);

    return c.json({ id }, 200);
  },
});
