import type { EnvVitNode } from "@vitnode/api/middlewares/global.middleware";
import type { Context } from "hono";

import { z } from "@hono/zod-openapi";
import { writeAuditLog } from "@vitnode/api/lib/audit/write";

import { manifest } from "../manifest.gen";
import { defineEvent } from "./builders";
export type Ctx = Context<EnvVitNode>;
export type Db = Omit<Ctx["var"]["db"], "$client">;
export const body = <S extends z.ZodType>(schema: S) => ({
  content: { "application/json": { schema } },
  required: true,
});
export const ok = <S extends z.ZodType>(schema: S) => ({
  200: {
    content: { "application/json": { schema } },
    description: "Successful operation",
  },
});
/**
 * Emitted after the Commerce write commits. `action` identifies the change
 * (for example, `store.updated`) and `id` is the affected record ID as a string.
 * Read the record for its current state before acting on the notification.
 */
export const changeEvent = defineEvent({
  name: "commerce.changed",
  payload: z.object({ action: z.string(), id: z.string() }),
});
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
      action: "commerce." + action,
      target: { type: action.split(".")[0] ?? "store", id },
    },
    db,
  );
export const changed = async (c: Ctx, action: string, id: number | string) =>
  c
    .get("events")
    .emit(changeEvent, { action, id: String(id) }, { pluginId: manifest.id });
export const sandbox = (c: Ctx) =>
  c.get("core").payments.providers.filter(p => p.sandbox === true);
