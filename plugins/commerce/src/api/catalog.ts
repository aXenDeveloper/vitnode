import { z } from "@hono/zod-openapi";
import { and, eq, inArray, isNull } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";

import {
  commerce_prices as prices,
  commerce_products as products,
} from "../database/catalog";
import { commerce_store as store } from "../database/store";
import { editSchema, effective, type Product, productView } from "../schemas";
import { admin } from "../staff-permissions";
import { buildRoute } from "./builders";
import { audit, body, changed, type Ctx, type Db, ok } from "./common";

export type Available = (db: Db, source: string) => Promise<boolean>;
export const lockStore = async (db: Db) =>
  (await db.select().from(store).where(eq(store.id, 1)).for("update"))[0];
export const recordPrices = async (
  db: Db,
  items: Product[],
  enabled: boolean,
  channel: string,
) => {
  if (!items.length) return;
  const now = new Date();
  await db
    .update(prices)
    .set({ endsAt: now })
    .where(
      and(
        inArray(
          prices.productId,
          items.map(p => p.id),
        ),
        isNull(prices.endsAt),
      ),
    );
  const rows = items.flatMap(product =>
    effective(product, enabled).flatMap(v =>
      v.amount === null
        ? []
        : [
            {
              productId: product.id,
              revision: product.revision,
              variant: v.name,
              amount: v.amount,
              currency: product.currency,
              channel,
              startsAt: now,
            },
          ],
    ),
  );
  if (rows.length) await db.insert(prices).values(rows);
};
export const togglePrices = async (
  db: Db,
  enabled: boolean,
  channel: string,
) => {
  const active = await db
    .select()
    .from(products)
    .where(eq(products.status, "active"));
  await recordPrices(db, active, enabled, channel);
};
export const saveProduct = async (
  c: Ctx,
  input: z.infer<typeof editSchema>,
  available: Available,
) => {
  const data = editSchema.parse(input);
  const product = await c.get("db").transaction(async tx => {
    const s = await lockStore(tx);
    if (!s || (data.status === "active" && !(await available(tx, data.source))))
      throw new HTTPException(409);
    const values = {
      ...data,
      revision: data.revision + 1,
      currency: s.currency,
    };
    const [row] = data.revision
      ? await tx
          .update(products)
          .set(values)
          .where(
            and(
              eq(products.source, data.source),
              isNull(products.marketplaceSellerId),
              eq(products.revision, data.revision),
            ),
          )
          .returning()
      : await tx
          .insert(products)
          .values(values)
          .onConflictDoNothing()
          .returning();
    if (!row) throw new HTTPException(409);
    await recordPrices(tx, [row], s.enabled, s.channel);
    await audit(c, tx, "product.saved", row.id);
    return productView.parse(row);
  });
  await changed(c, "product.saved", product.id);
  return product;
};
export const catalogRoutes = (available: Available) =>
  [
    buildRoute({
      adminStaffPermission: admin.canCatalog,
      route: {
        method: "get",
        path: "/products",
        responses: ok(
          z.object({
            products: z.array(productView),
            history: z.array(
              z.object({
                productId: z.int(),
                variant: z.string(),
                amount: z.int(),
                currency: z.string(),
                start: z.string(),
                end: z.string().nullable(),
              }),
            ),
          }),
        ),
      },
      handler: async c => {
        const db = c.get("db");
        const [items, history] = await Promise.all([
          db.select().from(products),
          db.select().from(prices),
        ]);
        return c.json(
          {
            products: items.map(p => productView.parse(p)),
            history: history.map(
              ({ productId, variant, amount, currency, startsAt, endsAt }) => ({
                productId,
                variant,
                amount,
                currency,
                start: startsAt.toISOString(),
                end: endsAt?.toISOString() ?? null,
              }),
            ),
          },
          200,
        );
      },
    }),
    buildRoute({
      adminStaffPermission: admin.canCatalog,
      route: {
        method: "put",
        path: "/products",
        request: { body: body(editSchema) },
        responses: ok(productView),
      },
      handler: async c =>
        c.json(await saveProduct(c, c.req.valid("json"), available), 200),
    }),
  ] as const;
