import { z } from "@hono/zod-openapi";

import { buildRoute } from "@/builders";
import { core_moderation_bans } from "@/database/bans";
import { moderationBanCreatedEvent } from "@/events/moderation";
import { writeAuditLog } from "@/lib/audit/write";
import { coreStaffPermissions } from "@/lib/core-staff-permissions";
import { forgetBanList } from "@/lib/moderation/ban-list.server";
import { normalizeBanValue } from "@/lib/moderation/bans";
import { json } from "@/modules/moderation/moderation.schema";

import { banErrorSchema, createBanSchema } from "../bans.schema";

const YEAR_MS = 365 * 24 * 60 * 60 * 1000;

export const createBanAdminRoute = buildRoute({
  adminStaffPermission: coreStaffPermissions.admin.bans.canManage,
  route: {
    method: "post",
    path: "/",
    description:
      "Add an IP address or range, an email address or an email domain to the ban list (Admin only). The value is normalized: host bits of a range are cleared, a bare IPv6 address becomes its `/64`, an email address is canonicalized",
    request: {
      body: {
        required: true,
        content: { "application/json": { schema: createBanSchema } },
      },
    },
    responses: {
      201: json(
        z.object({ id: z.number(), value: z.string() }),
        "Ban added, with the value as stored",
      ),
      400: json(
        banErrorSchema,
        "`invalid_value` for a value that is not valid for its kind, `invalid_expiration` for a past or too distant expiry",
      ),
      403: { description: "Access Denied" },
      409: json(banErrorSchema, "`duplicate`: this value is already listed"),
    },
  },
  handler: async c => {
    const body = c.req.valid("json");
    const value = normalizeBanValue(body.kind, body.value);
    if (!value) return c.json({ error: "invalid_value" }, 400);

    const expiresAt = body.expiresAt ? new Date(body.expiresAt) : null;
    if (
      expiresAt &&
      (expiresAt.getTime() <= Date.now() ||
        expiresAt.getTime() > Date.now() + 10 * YEAR_MS)
    ) {
      return c.json({ error: "invalid_expiration" }, 400);
    }

    const table = core_moderation_bans;
    const created = await c.get("db").transaction(async tx => {
      const [row] = await tx
        .insert(table)
        .values({
          createdById: c.get("admin")?.user.id ?? null,
          expiresAt,
          kind: body.kind,
          reason: body.reason,
          scope: body.scope,
          value,
        })
        .onConflictDoNothing({ target: [table.kind, table.value] })
        .returning({ id: table.id });
      if (!row) return null;

      await writeAuditLog(
        c,
        {
          action: "ban.created",
          metadata: {
            expiresAt: expiresAt?.toISOString() ?? null,
            kind: body.kind,
            scope: body.scope,
          },
          target: { id: row.id, label: body.kind, type: "ban" },
        },
        tx,
      );

      return row;
    });
    if (!created) return c.json({ error: "duplicate" }, 409);

    await forgetBanList(c);
    await c.get("events").emit(moderationBanCreatedEvent, {
      banId: created.id,
      kind: body.kind,
      sanctionId: null,
      scope: body.scope,
    });

    return c.json({ id: created.id, value }, 201);
  },
});
