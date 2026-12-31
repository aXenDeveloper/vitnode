import { z } from "@hono/zod-openapi";
import { and, desc, eq, gt, inArray, ne } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";

import { buildRoute } from "@/builders";
import { core_audit_logs as logs } from "@/database/audit";
import { core_users_known_devices as known } from "@/database/sessions";
import { core_users as users } from "@/database/users";
import { writeAuditLog } from "@/lib/audit/write";
import { requireModerator } from "@/lib/moderation/access";
import { WARNING_PERMISSIONS } from "@/lib/moderation/warnings";
import {
  hasWarningPermission,
  warningTargetRefusal,
} from "@/lib/moderation/warnings/access";
import { manifest } from "@/manifest";
import { json } from "@/modules/openapi";

import {
  collectSignals,
  comparableRegistration,
  reviewKey,
} from "../lib/related-accounts";
import { loadMember } from "../lib/sanctions";
import { body, idParams } from "../warnings.schema";

const account = z.object({
  id: z.number(),
  name: z.string(),
  browsers: z.number(),
  registration: z.boolean(),
  last: z.string(),
  reviewed: z.boolean(),
});

export const reviewAccountsRoute = buildRoute({
  route: {
    method: "post",
    path: "/members/{id}/related-accounts",
    description:
      "Review related sign-ins without exposing device identifiers or addresses",
    request: {
      params: idParams,
      ...body(
        z.object({
          decision: z
            .object({
              otherId: z.number().int().positive(),
              explained: z.boolean(),
              last: z.string(),
            })
            .nullable(),
        }),
      ),
    },
    responses: {
      200: json(z.object({ accounts: z.array(account) }), "Candidate accounts"),
      401: { description: "Sign in first" },
      403: { description: "Not allowed" },
      404: { description: "No such member" },
      409: { description: "Review has changed" },
    },
  },
  handler: async c => {
    const moderator = await requireModerator(c);
    if (
      !hasWarningPermission(
        moderator.set,
        WARNING_PERMISSIONS.reviewAccounts,
      ) ||
      !hasWarningPermission(moderator.set, WARNING_PERMISSIONS.view)
    )
      throw new HTTPException(403);
    const { id } = c.req.valid("param");
    const { decision } = c.req.valid("json");
    const user = await loadMember(c, id);
    if (await warningTargetRefusal(c, moderator, user))
      throw new HTTPException(403);
    c.header("Cache-Control", "private, no-store");
    await writeAuditLog(c, {
      area: "moderator",
      action: "account_links.viewed",
      target: { type: "user", id, label: user.name },
    });

    const db = c.get("db");
    const days = Math.min(30, c.get("core").privacy.ipRetentionDays || 30);
    const cutoff = new Date(Date.now() - days * 86400000);
    const [signup] = await db
      .select({ ip: users.ipAddress, at: users.createdAt })
      .from(users)
      .where(and(eq(users.id, id), gt(users.createdAt, cutoff)));
    const devices = await db
      .select({ key: known.deviceHash, at: known.lastSignInAt })
      .from(known)
      .where(and(eq(known.userId, id), gt(known.lastSignInAt, cutoff)))
      .orderBy(desc(known.lastSignInAt))
      .limit(12);
    const own = new Map(devices.map(row => [row.key, row.at.getTime()]));
    const shared = devices.length
      ? await db
          .select({
            id: known.userId,
            at: known.lastSignInAt,
            key: known.deviceHash,
          })
          .from(known)
          .where(
            and(
              ne(known.userId, id),
              gt(known.lastSignInAt, cutoff),
              inArray(known.deviceHash, [...own.keys()]),
            ),
          )
          .orderBy(desc(known.lastSignInAt))
          .limit(60)
      : [];
    const peers =
      signup && comparableRegistration(signup.ip)
        ? await db
            .select({ id: users.id, at: users.createdAt })
            .from(users)
            .where(
              and(
                ne(users.id, id),
                eq(users.ipAddress, signup.ip),
                gt(users.createdAt, cutoff),
              ),
            )
            .orderBy(desc(users.createdAt))
            .limit(20)
        : [];
    const links = collectSignals(
      shared.map(row => ({
        id: row.id,
        at: new Date(Math.max(row.at.getTime(), own.get(row.key) ?? 0)),
      })),
      peers,
      signup?.at ?? new Date(0),
    );

    const candidates = links.size
      ? await db
          .select({ id: users.id, name: users.name, roleId: users.roleId })
          .from(users)
          .where(inArray(users.id, [...links.keys()].slice(0, 20)))
      : [];
    const visible = await Promise.all(
      candidates.map(async member => {
        const evidence = links.get(member.id);
        if (!evidence || (await warningTargetRefusal(c, moderator, member)))
          return null;

        return {
          id: member.id,
          name: member.name,
          browsers: evidence.browsers,
          registration: evidence.registration,
          last: new Date(evidence.last).toISOString(),
          key: reviewKey(id, member.id, evidence),
        };
      }),
    );
    const rows = visible.filter(row => row !== null);
    if (decision) {
      const row = rows.find(
        item => item.id === decision.otherId && item.last === decision.last,
      );
      if (!row) throw new HTTPException(409);
      const saved = await writeAuditLog(c, {
        area: "moderator",
        action: "account_links.reviewed",
        target: { type: "account_pair", id: row.key, label: null },
        metadata: { explained: decision.explained },
      });
      if (!saved) throw new HTTPException(409);
    }
    const reviews = rows.length
      ? await db
          .select({ key: logs.targetId, meta: logs.metadata })
          .from(logs)
          .where(
            and(
              eq(logs.pluginId, manifest.id),
              eq(logs.area, "moderator"),
              eq(logs.action, "account_links.reviewed"),
              eq(logs.targetType, "account_pair"),
              inArray(
                logs.targetId,
                rows.map(row => row.key),
              ),
            ),
          )
          .orderBy(desc(logs.id))
          .limit(100)
      : [];
    const accounts = rows
      .map(({ key, ...row }) => ({
        ...row,
        reviewed:
          reviews.find(review => review.key === key)?.meta.explained === true,
      }))
      .sort((a, b) => b.browsers - a.browsers || b.last.localeCompare(a.last));

    return c.json({ accounts }, 200);
  },
});
