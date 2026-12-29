import { z } from "@hono/zod-openapi";
import { eq } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";

import {
  type Badge,
  badgeSchema,
  settingsSchema,
  collectionSchema,
  DEFAULT_XP,
  XP_PER_LEVEL,
} from "@/contract";
import {
  achievement_progress as progress,
  achievement_settings as settings,
} from "@/database/achievements";
import { staffPermissions } from "@/staff-permissions";

import { buildRoute, settingsChangedEvent } from "./builders";

const privateHeaders = { "Cache-Control": "private, no-store" };
const json = <T extends z.ZodType>(schema: T, description: string) => ({
  content: { "application/json": { schema } },
  description,
});
const adminStaffPermission = staffPermissions.admin.badges.canManage;

export const catalog = (
  definitions: Badge[],
  rows: (typeof settings.$inferSelect)[],
) => {
  const byId = new Map(rows.map(row => [row.ruleId, row]));
  return definitions.map(definition => {
    const row = byId.get(definition.id);
    const icon = settingsSchema.shape.icon.safeParse(row?.icon);
    return {
      ...definition,
      enabled: row?.enabled ?? true,
      xp: row?.xp ?? DEFAULT_XP,
      icon: icon.success ? icon.data : definition.icon,
    };
  });
};

// Only completed rules contribute. Settings apply to previous awards too.
// Disabling a rule pauses future awards without taking earned XP away.
export const levelProgress = (xp: number) => ({
  xp,
  level: 1 + Math.floor(xp / XP_PER_LEVEL),
  levelXp: xp % XP_PER_LEVEL,
  nextLevelXp: XP_PER_LEVEL - (xp % XP_PER_LEVEL),
});

export const achievementRoutes = (definitions: Badge[]) => ({
  mine: buildRoute({
    route: {
      method: "get",
      path: "/mine",
      responses: {
        200: json(collectionSchema, "Your level, XP and active achievements"),
        401: { description: "Sign in first" },
      },
    },
    handler: async c => {
      const user = c.get("user");
      if (!user) throw new HTTPException(401);
      const db = c.get("db");
      const [overrides, rows] = await Promise.all([
        db.select().from(settings),
        db.select().from(progress).where(eq(progress.userId, user.id)),
      ]);
      const byId = new Map(rows.map(row => [row.ruleId, row]));
      const rewards = catalog(definitions, overrides);
      const xp = rewards.reduce(
        (sum, badge) => (byId.get(badge.id)?.earnedAt ? sum + badge.xp : sum),
        0,
      );
      const badges = rewards
        .filter(b => b.enabled)
        .map(b => {
          const row = byId.get(b.id);
          return {
            ...b,
            earnedAt: row?.earnedAt?.toISOString() ?? null,
            count: row?.earnedAt ? b.goal : (row?.evidence.length ?? 0),
          };
        });
      return c.json({ badges, ...levelProgress(xp) }, 200, privateHeaders);
    },
  }),
  list: buildRoute({
    adminStaffPermission,
    route: {
      method: "get",
      path: "/badges",
      responses: {
        200: json(z.array(badgeSchema), "All registered achievement rules"),
        403: { description: "Missing badge management permission" },
      },
    },
    handler: async c =>
      c.json(
        catalog(definitions, await c.get("db").select().from(settings)),
        200,
        privateHeaders,
      ),
  }),
  edit: buildRoute({
    adminStaffPermission,
    route: {
      method: "put",
      path: "/badges",
      request: {
        body: {
          required: true,
          content: { "application/json": { schema: settingsSchema } },
        },
      },
      responses: {
        200: json(settingsSchema, "Updated badge"),
        404: { description: "Rule no longer installed" },
      },
    },
    handler: async c => {
      const values = c.req.valid("json");
      const { id: ruleId, icon, enabled, xp } = values;
      if (!definitions.some(rule => rule.id === ruleId))
        throw new HTTPException(404);
      await c
        .get("db")
        .insert(settings)
        .values({ ruleId, icon, enabled, xp })
        .onConflictDoUpdate({
          target: settings.ruleId,
          set: { icon, enabled, xp },
        });
      await c.get("events").emit(settingsChangedEvent, values);
      return c.json(values, 200, privateHeaders);
    },
  }),
});
