import type { EnvVitNode } from "@vitnode/api/middlewares/global.middleware";
import type { Table } from "drizzle-orm";
import type { Context } from "hono";

import { OpenAPIHono } from "@hono/zod-openapi";
import { userAvatarUpdatedEvent } from "@vitnode/api/events/users";
import { describe, expect, it } from "vitest";

import { achievementRoutes, catalog } from "./api/routes";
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
  const { mine } = achievementRoutes([rule]);
  app.openapi(mine.route, mine.handler);
  return {
    memory,
    emitted,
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
    expect(await response.json()).toEqual([
      { ...rule, icon: "diamond", enabled: true, count: 1, earnedAt: null },
    ]);
    await instance.credit(57);
    await instance.credit(58);
    expect(instance.emitted).toEqual([{ userId: 2, id: rule.id }]);
    expect(instance.memory.rows(progress)).toEqual([
      expect.objectContaining({ earnedAt: expect.any(Date), evidence: [] }),
    ]);
    expect(await (await instance.mine("3")).json()).toEqual([
      expect.objectContaining({ count: 0, earnedAt: null }),
    ]);
  });
  it("does not track disabled achievements or expose them to the collection", async () => {
    const instance = site(false);
    await instance.credit(1);
    expect(instance.memory.rows(progress)).toEqual([]);
    expect(await (await instance.mine("2")).json()).toEqual([]);
  });
  it("rejects duplicate rules", () => {
    expect(() => collectRules([custom, custom])).toThrow(
      "Duplicate achievement",
    );
  });
  it("never renders arbitrary graphics from stale overrides", () => {
    expect(
      catalog([rule], [{ ruleId: rule.id, icon: "removed", enabled: true }]),
    ).toEqual([{ ...rule, enabled: true }]);
  });
});
