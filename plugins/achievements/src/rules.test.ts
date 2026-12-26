import type { EnvVitNode } from "@vitnode/api/middlewares/global.middleware";
import type { Table } from "drizzle-orm";
import type { Context } from "hono";

import { OpenAPIHono } from "@hono/zod-openapi";
import { userAvatarUpdatedEvent } from "@vitnode/api/events/users";
import { rememberRequestStaffPermissions } from "@vitnode/api/lib/staff-permission-cache";
import { describe, expect, it } from "vitest";

import { achievementRoutes, catalog, levelProgress } from "./api/routes";
import {
  achievement_progress as progress,
  achievement_settings as settings,
} from "./database/achievements";
import { collectRules, defineAchievement } from "./rules";

const source = new URL(
  "../../../packages/api/src/tests/memory-db.ts",
  import.meta.url,
).href;
const { createMemoryDb } = (await import(source)) as {
  createMemoryDb: (seed: [Table, object[]][]) => {
    db: object;
    rows: (table: Table) => Record<string, unknown>[];
  };
};
const custom = defineAchievement({
  id: "example.artist",
  title: { en: "Artist" },
  description: { en: "Use two different avatars." },
  goal: 2,
  icon: "crown",
  event: userAvatarUpdatedEvent,
  credit: ({ userId, fileId }) =>
    fileId === null ? null : { userId, key: String(fileId) },
});
const rule = custom.definition;
const site = (enabled?: boolean) => {
  const memory = createMemoryDb([
    [
      settings,
      enabled === undefined
        ? []
        : [{ ruleId: rule.id, enabled, icon: "diamond" }],
    ],
  ]);
  const emitted: unknown[] = [];
  const app = new OpenAPIHono<EnvVitNode>();
  app.use("*", async (c, next) => {
    c.set("db", memory.db as Context<EnvVitNode>["var"]["db"]);
    c.set("events", {
      emit: (_event: unknown, data: unknown) => emitted.push(data),
    } as unknown as Context<EnvVitNode>["var"]["events"]);
    if (c.req.header("admin")) {
      c.set("admin", {
        user: { id: 8, roleId: 1 },
      } as Context<EnvVitNode>["var"]["admin"]);
      rememberRequestStaffPermissions(
        c as Context<EnvVitNode>,
        { type: "admin", userId: 8 },
        {
          staff: true,
          root: false,
          permissions: [
            {
              plugin: "@vitnode/achievements",
              module: "badges",
              permission: "can_manage",
            },
          ],
        },
        { live: false },
      );
    }
    if (c.req.header("user"))
      c.set("user", {
        id: Number(c.req.header("user")),
      } as Context<EnvVitNode>["var"]["user"]);
    await next();
  });
  app.post("/credit", async c => {
    const payload = userAvatarUpdatedEvent.payload.parse(await c.req.json());
    await custom.listener.handler(c, payload, {
      eventId: "delivery",
      actor: { type: "system" },
      emittedAt: new Date(),
      name: userAvatarUpdatedEvent.name,
      pluginId: userAvatarUpdatedEvent.pluginId,
      payload,
    });
    return c.json({ ok: true });
  });
  const { mine, edit } = achievementRoutes([rule]);
  app.openapi(edit.route, edit.handler);
  app.openapi(mine.route, mine.handler);
  return {
    memory,
    emitted,
    update: async (xp: number, enabled = true, admin = true) =>
      app.request("/badges", {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          admin: admin ? "1" : "",
        },
        body: JSON.stringify({ id: rule.id, icon: "diamond", enabled, xp }),
      }),
    credit: async (fileId: number | null) => {
      const res = await app.request("/credit", {
        method: "POST",
        body: JSON.stringify({ fileId, userId: 2 }),
      });
      expect(res.status).toBe(200);
    },
    mine: async (user?: string) =>
      await app.request("/mine", { headers: user ? { user } : {} }),
  };
};

describe("Member achievements", () => {
  it("credits a newly installed rule before its first configuration change", async () => {
    const instance = site();
    await instance.credit(41);
    await instance.credit(42);
    expect(instance.emitted).toEqual([{ userId: 2, id: rule.id }]);
  });
  it("counts unique qualifying actions, awards once and keeps progress private", async () => {
    const instance = site(true);
    await instance.credit(null);
    await instance.credit(42);
    await instance.credit(42);
    expect(instance.emitted).toEqual([]);
    expect((await instance.mine()).status).toBe(401);
    const response = await instance.mine("2");
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect(await response.json()).toEqual({
      ...levelProgress(0),
      badges: [
        {
          ...rule,
          icon: "diamond",
          enabled: true,
          xp: 100,
          count: 1,
          earnedAt: null,
        },
      ],
    });
    await instance.credit(57);
    await instance.credit(58);
    expect(instance.emitted).toEqual([{ userId: 2, id: rule.id }]);
    expect(instance.memory.rows(progress)).toEqual([
      expect.objectContaining({ earnedAt: expect.any(Date), evidence: [] }),
    ]);
    expect(await (await instance.mine("3")).json()).toMatchObject({
      xp: 0,
      level: 1,
      badges: [{ count: 0, earnedAt: null }],
    });
  });
  it("does not track disabled achievements or expose them to the collection", async () => {
    const instance = site(false);
    await instance.credit(1);
    expect(instance.memory.rows(progress)).toEqual([]);
    expect(await (await instance.mine("2")).json()).toEqual({
      badges: [],
      ...levelProgress(0),
    });
  });
  it("starts all registered badges at 100 XP and all members at level one", async () => {
    const definitions = collectRules([custom]).map(item => item.definition);
    expect(catalog(definitions, []).every(b => b.xp === 100)).toBe(true);
    expect(await (await site().mine("2")).json()).toMatchObject({
      xp: 0,
      level: 1,
      levelXp: 0,
      nextLevelXp: 300,
    });
    expect(levelProgress(299)).toMatchObject({
      level: 1,
      levelXp: 299,
      nextLevelXp: 1,
    });
    expect(levelProgress(300)).toMatchObject({
      level: 2,
      levelXp: 0,
      nextLevelXp: 300,
    });
    expect(levelProgress(945)).toMatchObject({
      level: 4,
      levelXp: 45,
      nextLevelXp: 255,
    });
  });
  it("updates earned XP without replaying an award and preserves points while paused", async () => {
    const instance = site();
    await instance.credit(41);
    await instance.credit(42);
    await instance.credit(42);
    const mine = async () => await (await instance.mine("2")).json();
    expect(await mine()).toMatchObject({ xp: 100, level: 1 });
    expect((await instance.update(350)).status).toBe(200);
    expect(await mine()).toMatchObject({
      xp: 350,
      level: 2,
      levelXp: 50,
      nextLevelXp: 250,
      badges: [{ xp: 350 }],
    });
    expect((await instance.update(350, false)).status).toBe(200);
    expect(await mine()).toMatchObject({ xp: 350, level: 2, badges: [] });
    expect((await instance.update(0)).status).toBe(200);
    expect(await mine()).toMatchObject({
      xp: 0,
      level: 1,
      badges: [{ xp: 0 }],
    });
  });
  it("rejects invalid XP amounts before writing settings", async () => {
    const instance = site();
    expect((await instance.update(350, true, false)).status).toBe(403);
    for (const value of [-1, 0.5, 10001])
      expect((await instance.update(value)).status).toBe(400);
    expect(instance.memory.rows(settings)).toEqual([]);
  });
  it("rejects duplicate rules", () => {
    expect(() => collectRules([custom, custom])).toThrow(
      "Duplicate achievement",
    );
  });
  it("never renders arbitrary graphics from stale overrides", () => {
    expect(
      catalog(
        [rule],
        [{ ruleId: rule.id, icon: "removed", enabled: true, xp: 100 }],
      ),
    ).toEqual([{ ...rule, enabled: true, xp: 100 }]);
  });
});
