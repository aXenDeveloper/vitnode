import type { EnvVitNode } from "@vitnode/api/middlewares/global.middleware";
import type { Context } from "hono";

import { z } from "@hono/zod-openapi";
import { writeAuditLog } from "@vitnode/api/lib/audit/write";
import { and, eq } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";

import { members, sellers } from "../database/sellers";
import { manifest } from "../manifest.gen";
import { defineEvent } from "./builders";
import { type Access, permitted } from "./seller-policy";
export type Ctx = Context<EnvVitNode>;
export type Db = Omit<Ctx["var"]["db"], "$client">;

export const member = (c: Ctx) => {
  c.header("Cache-Control", "private, no-store");
  const user = c.get("user");
  if (!user) throw new HTTPException(401);
  return user.id;
};

/** Use in a transaction for writes. Team changes lock the parent before modifying membership. */
export const sellerAccess = async (
  db: Db,
  userId: number,
  sellerId: number,
  ability: Access,
) => {
  const [seller] = await db
    .select()
    .from(sellers)
    .where(eq(sellers.id, sellerId))
    .for(ability === "owner" ? "update" : "share");
  if (!seller?.ownerId) throw new HTTPException(403);
  const role =
    seller.ownerId === userId
      ? "owner"
      : ((
          await db
            .select({ role: members.role })
            .from(members)
            .where(
              and(eq(members.sellerId, sellerId), eq(members.userId, userId)),
            )
        )[0]?.role ?? null);
  if (
    !permitted(role, ability) ||
    (ability === "edit" && seller.status !== "verified")
  )
    throw new HTTPException(403);
  return seller;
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
export const changeEvent = defineEvent({
  name: "marketplace.changed",
  payload: z.object({ action: z.string(), id: z.string() }),
});
export const changed = async (c: Ctx, action: string, id: number | string) =>
  c
    .get("events")
    .emit(changeEvent, { action, id: String(id) }, { pluginId: manifest.id });

export const audit = async (
  c: Ctx,
  db: Db,
  action: string,
  id: number | string,
) =>
  writeAuditLog(
    c,
    {
      pluginId: manifest.id,
      action: "marketplace." + action,
      target: { type: action.split(".")[0] ?? "seller", id },
    },
    db,
  );

/** Audit in the transaction, notify after commit. */
export const write = async (
  c: Ctx,
  action: string,
  update: (tx: Db) => Promise<number | { replay: number }>,
) => {
  const id = await c.get("db").transaction(async tx => {
    const target = await update(tx);
    if (typeof target === "object") return target;
    await audit(c, tx, action, target);
    return target;
  });
  if (typeof id === "object") return { id: id.replay };
  await changed(c, action, id);
  return { id };
};
