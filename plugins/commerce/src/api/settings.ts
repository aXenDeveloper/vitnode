import { z } from "@hono/zod-openapi";
import { eq } from "drizzle-orm";

import { commerce_store as store } from "../database/store";
import { settingsSchema } from "../schemas";
import { admin } from "../staff-permissions";
import { buildRoute } from "./builders";
import { lockStore, togglePrices } from "./catalog";
import { audit, body, changed, type Db, ok } from "./common";

export const readStore = async (db: Db) =>
  (await db.select().from(store).where(eq(store.id, 1)).limit(1))[0];
export const settingsRoutes = [
  buildRoute({
    adminStaffPermission: admin.canView,
    route: {
      method: "get",
      path: "/settings",
      responses: ok(
        z.object({ settings: settingsSchema, providers: z.array(z.string()) }),
      ),
    },
    handler: async c =>
      c.json(
        {
          settings: settingsSchema.parse(
            (await readStore(c.get("db"))) ?? {
              name: "Commerce",
              currency: "PLN",
              timezone: "Europe/Warsaw",
              enabled: false,
            },
          ),
          providers: c
            .get("payments")
            .providers()
            .map(p => p.name),
        },
        200,
      ),
  }),
  buildRoute({
    adminStaffPermission: admin.canEdit,
    route: {
      method: "put",
      path: "/settings",
      request: { body: body(settingsSchema) },
      responses: ok(settingsSchema),
    },
    handler: async c => {
      const values = c.req.valid("json");
      await c.get("db").transaction(async tx => {
        const prior = await lockStore(tx);
        if (prior && prior.enabled !== values.enabled)
          await togglePrices(tx, values.enabled, prior.channel);
        await tx
          .insert(store)
          .values({ ...values, id: 1 })
          .onConflictDoUpdate({ target: store.id, set: values });
        await audit(c, tx, "store.updated", 1);
      });
      await changed(c, "store.updated", 1);
      return c.json(values, 200);
    },
  }),
] as const;
