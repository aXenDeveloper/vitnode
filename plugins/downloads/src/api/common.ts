import type { EnvVitNode } from "@vitnode/api/middlewares/global.middleware";
import type { Context } from "hono";

import { z } from "@hono/zod-openapi";
import { writeAuditLog } from "@vitnode/api/lib/audit/write";
import { HTTPException } from "hono/http-exception";

import { manifest } from "../manifest.gen";
import { defineEvent } from "./builders";

export type Ctx = Context<EnvVitNode>;
export type Db = Omit<Ctx["var"]["db"], "$client">;
/** Optional live offer discovery. Delivery always uses local licenses. */
export type CommerceOffers = (c: Ctx, sources: string[]) => Promise<string[]>;
export const member = (c: Ctx) => {
  const user = c.get("user");
  if (!user) throw new HTTPException(401);
  return user.id;
};
export const body = <S extends z.ZodType>(schema: S) => ({
  required: true,
  content: { "application/json": { schema } },
});
export const ok = <S extends z.ZodType>(schema: S) => ({
  200: {
    content: { "application/json": { schema } },
    description: "Successful operation",
  },
});
export const written = ok(z.object({ id: z.int() }));

/** After a committed change, consumers may refresh the affected record. */
export const changeEvent = defineEvent({
  name: "downloads.changed",
  payload: z.object({ action: z.string(), id: z.int() }),
});

export const changed = async (c: Ctx, action: string, id: number) => {
  await c
    .get("events")
    .emit(changeEvent, { action, id }, { pluginId: manifest.id });
  return { id };
};

export const asAdmin = async (
  c: Ctx,
  action: string,
  update: (tx: Db, adminId: number) => Promise<number>,
) => {
  const admin = c.get("admin");
  if (!admin) throw new HTTPException(403);
  const id = await c.get("db").transaction(async tx => {
    const targetId = await update(tx, admin.user.id);
    await writeAuditLog(
      c,
      {
        pluginId: manifest.id,
        action: "downloads." + action,
        target: { type: action.split(".")[0] ?? "resource", id: targetId },
      },
      tx,
    );
    return targetId;
  });
  return changed(c, action, id);
};
