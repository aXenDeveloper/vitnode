import { z } from "@hono/zod-openapi";
import { and, desc, eq, gt, inArray, ne } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";

import { buildRoute } from "@/builders";
import {
  core_sessions as sessions,
  core_sessions_known_devices as devices,
} from "@/database/sessions";
import { core_users as users } from "@/database/users";
import { writeAuditLog } from "@/lib/audit/write";
import { requireModerator } from "@/lib/moderation/access";
import { WARNING_PERMISSIONS } from "@/lib/moderation/warnings";
import {
  hasWarningPermission,
  warningTargetRefusal,
} from "@/lib/moderation/warnings/access";
import { json } from "@/modules/openapi";

import { maskAddress, reviewAddress } from "../lib/ip-review";
import { loadMember } from "../lib/sanctions";
import { body, idParams } from "../warnings.schema";

const entry = z.object({
  address: z.string(),
  at: z.string(),
  registration: z.boolean(),
  network: z.string().nullable(),
  members: z.array(z.object({ id: z.number(), name: z.string() })),
});

export const inspectIpsRoute = buildRoute({
  route: {
    method: "post",
    path: "/members/{id}/ip-review",
    description:
      "Review retained registration and active session IPs for one member",
    request: { params: idParams, ...body(z.object({ reveal: z.boolean() })) },
    responses: {
      200: json(
        z.object({ entries: z.array(entry) }),
        "Recent network addresses",
      ),
      401: { description: "Sign in first" },
      403: { description: "Not allowed" },
      404: { description: "No such member" },
    },
  },
  handler: async c => {
    const moderator = await requireModerator(c);
    const { id } = c.req.valid("param");
    const { reveal } = c.req.valid("json");
    if (
      !hasWarningPermission(moderator.set, WARNING_PERMISSIONS.inspectIps) ||
      !hasWarningPermission(moderator.set, WARNING_PERMISSIONS.view) ||
      (reveal &&
        !hasWarningPermission(moderator.set, WARNING_PERMISSIONS.revealIps))
    ) {
      throw new HTTPException(403);
    }
    const user = await loadMember(c, id);
    if (await warningTargetRefusal(c, moderator, user))
      throw new HTTPException(403);

    c.header("Cache-Control", "private, no-store");
    await writeAuditLog(c, {
      action: "ip_review.viewed",
      area: "moderator",
      metadata: { reveal },
      target: { type: "user", id, label: user.name },
    });
    const db = c.get("db");
    const { ipRetentionDays, networkLabel } = c.get("core").privacy;
    const cutoff =
      ipRetentionDays > 0
        ? new Date(Date.now() - ipRetentionDays * 86400000)
        : null;
    const [signups, active] = await Promise.all([
      db
        .select({ ip: users.ipAddress, at: users.createdAt })
        .from(users)
        .where(
          and(
            eq(users.id, id),
            cutoff ? gt(users.createdAt, cutoff) : undefined,
          ),
        ),
      db
        .select({ ip: devices.ipAddress, at: devices.lastSeen })
        .from(sessions)
        .innerJoin(devices, eq(devices.id, sessions.deviceId))
        .where(
          and(
            eq(sessions.userId, id),
            gt(sessions.expiresAt, new Date()),
            cutoff ? gt(devices.lastSeen, cutoff) : undefined,
          ),
        )
        .orderBy(desc(devices.lastSeen))
        .limit(12),
    ]);
    const observations = [...signups, ...active].flatMap(row => {
      const address = reviewAddress(row.ip);

      return address && row.ip
        ? [
            {
              address,
              raw: row.ip,
              at: row.at.toISOString(),
              registration: signups[0] === row,
            },
          ]
        : [];
    });
    const values = [
      ...new Set(observations.flatMap(row => [row.raw, row.address])),
    ];
    const others = values.length
      ? await db
          .select({
            id: users.id,
            name: users.name,
            roleId: users.roleId,
            ip: users.ipAddress,
          })
          .from(users)
          .where(
            and(
              ne(users.id, id),
              inArray(users.ipAddress, values),
              cutoff ? gt(users.createdAt, cutoff) : undefined,
            ),
          )
          .orderBy(desc(users.id))
          .limit(25)
      : [];
    const visible = await Promise.all(
      others.map(async member =>
        (await warningTargetRefusal(c, moderator, member)) ? null : member,
      ),
    );
    const entries = observations.map(({ address, at, registration }) => {
      let network: null | string = null;
      if (networkLabel && reveal) {
        try {
          network = networkLabel(address)?.slice(0, 96) ?? null;
        } catch {
          network = null;
        }
      }

      return {
        at,
        registration,
        network,
        address: reveal ? address : maskAddress(address),
        members: visible.flatMap(member =>
          member && reviewAddress(member.ip) === address
            ? [{ id: member.id, name: member.name }]
            : [],
        ),
      };
    });

    return c.json({ entries }, 200);
  },
});
