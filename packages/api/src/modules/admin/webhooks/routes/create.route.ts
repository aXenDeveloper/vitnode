import { count, eq, sql } from "drizzle-orm";

import { buildRoute } from "@/builders";
import { core_webhooks } from "@/database/webhooks";
import { webhookCreatedEvent } from "@/events/webhooks";
import { writeAuditLog } from "@/lib/audit/write";
import { coreStaffPermissions } from "@/lib/core-staff-permissions";
import { WEBHOOK_LIMITS } from "@/lib/webhooks/const";
import { sealWebhookSecret } from "@/lib/webhooks/secret";
import { generateWebhookSecret } from "@/lib/webhooks/signature";
import { forgetWebhookSubscriptions } from "@/lib/webhooks/subscriptions";
import { webhookUrlHost } from "@/lib/webhooks/url";

import { validateWebhookBody } from "../lib/webhook-rows";
import {
  errorSchema,
  json,
  webhookBody,
  webhookSecretSchema,
  webhookUrlErrorSchema,
} from "../webhooks.schema";

const LOCK_WEBHOOKS = sql`lock table ${core_webhooks} in share row exclusive mode`;

export const createWebhookAdminRoute = buildRoute({
  adminStaffPermission: coreStaffPermissions.admin.webhooks.canManage,
  route: {
    method: "post",
    path: "/",
    description:
      "Add an outgoing webhook endpoint (Admin only). The response holds its signing secret, which is never shown again",
    request: {
      body: {
        required: true,
        content: { "application/json": { schema: webhookBody } },
      },
    },
    responses: {
      201: json(webhookSecretSchema, "Webhook created"),
      400: json(
        webhookUrlErrorSchema,
        "The URL may not be called (`invalid_url`, `insecure_protocol`, `private_address`, `dns_failed`) or an event is unknown (`unknown_event`)",
      ),
      403: { description: "Access Denied" },
      409: json(errorSchema, "The endpoint limit is reached (`limit_reached`)"),
    },
  },
  handler: async c => {
    const body = c.req.valid("json");
    const invalid = await validateWebhookBody(c, body);
    if (invalid) return c.json({ error: invalid }, 400);

    const secret = generateWebhookSecret();
    const created = await c.get("db").transaction(async tx => {
      await tx.execute(LOCK_WEBHOOKS);
      const [{ total }] = await tx
        .select({ total: count() })
        .from(core_webhooks);
      if (total >= WEBHOOK_LIMITS.maxWebhooks) return null;

      const [row] = await tx
        .insert(core_webhooks)
        .values({
          createdById: c.get("admin")?.user.id ?? null,
          enabled: body.enabled,
          events: [...new Set(body.events)],
          includePersonalData: body.includePersonalData,
          name: body.name,
          secret: "",
          url: body.url,
        })
        .returning({ id: core_webhooks.id });
      await tx
        .update(core_webhooks)
        .set({
          secret: await sealWebhookSecret(c, row.id, secret),
        })
        .where(eq(core_webhooks.id, row.id));
      await writeAuditLog(
        c,
        {
          action: "webhook.created",
          metadata: {
            enabled: body.enabled,
            events: body.events.length,
            host: webhookUrlHost(body.url),
            includePersonalData: body.includePersonalData,
          },
          target: { id: row.id, label: body.name, type: "webhook" },
        },
        tx,
      );

      return row;
    });
    if (!created) return c.json({ error: "limit_reached" }, 409);

    await forgetWebhookSubscriptions(c);
    await c.get("events").emit(webhookCreatedEvent, { webhookId: created.id });

    return c.json({ id: created.id, secret }, 201);
  },
});
