import { z } from "@hono/zod-openapi";
import { eq } from "drizzle-orm";
import { randomUUID } from "node:crypto";

import { buildRoute } from "@/builders";
import { core_webhook_deliveries, core_webhooks } from "@/database/webhooks";
import { webhookUpdatedEvent } from "@/events/webhooks";
import { writeAuditLog } from "@/lib/audit/write";
import { coreStaffPermissions } from "@/lib/core-staff-permissions";
import {
  WEBHOOK_DELIVERY_STATUSES,
  WEBHOOK_ERRORS,
  WEBHOOK_LIMITS,
  WEBHOOK_PING_EVENT,
} from "@/lib/webhooks/const";
import { runWebhookDelivery } from "@/lib/webhooks/deliver";
import { buildWebhookBody } from "@/lib/webhooks/dispatch";
import { sealWebhookSecret } from "@/lib/webhooks/secret";
import { generateWebhookSecret } from "@/lib/webhooks/signature";

import { findWebhookRow } from "../lib/webhook-rows";
import {
  errorSchema,
  idParams,
  json,
  webhookSecretSchema,
} from "../webhooks.schema";

export const rotateWebhookSecretAdminRoute = buildRoute({
  adminStaffPermission: coreStaffPermissions.admin.webhooks.canManage,
  route: {
    method: "post",
    path: "/{id}/rotate-secret",
    description:
      "Replace a webhook endpoint's signing secret (Admin only). The response holds the new secret, which is never shown again. The old one keeps signing for 24 hours - requests carry both signatures - so the receiver can switch without missing events",
    request: { params: idParams },
    responses: {
      200: json(webhookSecretSchema, "Secret rotated"),
      403: { description: "Access Denied" },
      404: json(errorSchema, "Webhook not found"),
    },
  },
  handler: async c => {
    const { id } = c.req.valid("param");
    const row = await findWebhookRow(c, id);
    if (!row) return c.json({ error: "not_found" }, 404);

    const secret = generateWebhookSecret();
    const sealed = await sealWebhookSecret(c, id, secret);
    await c.get("db").transaction(async tx => {
      await tx
        .update(core_webhooks)
        .set({
          previousSecret: row.secret,
          previousSecretExpiresAt: new Date(
            Date.now() + WEBHOOK_LIMITS.previousSecretHours * 60 * 60 * 1000,
          ),
          secret: sealed,
        })
        .where(eq(core_webhooks.id, id));
      await writeAuditLog(
        c,
        {
          action: "webhook.secret_rotated",
          target: { id, label: row.name, type: "webhook" },
        },
        tx,
      );
    });

    await c
      .get("events")
      .emit(webhookUpdatedEvent, { secretRotated: true, webhookId: id });

    return c.json({ id, secret }, 200);
  },
});

export const testWebhookAdminRoute = buildRoute({
  adminStaffPermission: coreStaffPermissions.admin.webhooks.canManage,
  route: {
    method: "post",
    path: "/{id}/test",
    description:
      "Send a `webhook.ping` event to an endpoint now and report how it answered (Admin only). One attempt, kept in the delivery log; it does not count towards turning a failing endpoint off. Works on a disabled endpoint too",
    request: { params: idParams },
    responses: {
      200: json(
        z.object({
          deliveryId: z.string(),
          durationMs: z.number().int(),
          error: z.enum(WEBHOOK_ERRORS).nullable(),
          responseStatus: z.number().int().nullable(),
          status: z.enum(WEBHOOK_DELIVERY_STATUSES),
        }),
        "The test delivery's result",
      ),
      403: { description: "Access Denied" },
      404: json(errorSchema, "Webhook not found"),
    },
  },
  handler: async c => {
    const { id } = c.req.valid("param");
    const row = await findWebhookRow(c, id);
    if (!row) return c.json({ error: "not_found" }, 404);

    const deliveryId = randomUUID();
    const eventId = randomUUID();
    const admin = c.get("admin");
    await c
      .get("db")
      .insert(core_webhook_deliveries)
      .values({
        body: buildWebhookBody({
          definition: { name: WEBHOOK_PING_EVENT, pluginId: "@vitnode/core" },
          envelope: {
            actor: admin
              ? { id: admin.user.id, type: "admin" }
              : { type: "system" },
            emittedAt: new Date(),
            eventId,
            payload: { webhookId: id },
          },
          includePersonalData: false,
        }),
        eventId,
        eventName: WEBHOOK_PING_EVENT,
        id: deliveryId,
        status: "pending",
        webhookId: id,
      });
    // A disabled endpoint is tested as if it were on: that is how an admin
    // checks a fix before turning it back on.
    const outcome = await runWebhookDelivery(c, deliveryId, {
      ignoreDisabled: true,
      tracked: false,
    });

    return c.json(
      {
        deliveryId,
        durationMs: outcome?.durationMs ?? 0,
        error: outcome?.error ?? null,
        responseStatus: outcome?.responseStatus ?? null,
        status: outcome?.status ?? "failed",
      },
      200,
    );
  },
});
