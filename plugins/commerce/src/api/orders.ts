import { z } from "@hono/zod-openapi";
import { inArray } from "drizzle-orm";
import { and, desc, eq } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";

import type { Enqueue } from "./fulfillment";
import type { CheckoutDestination } from "./payment";

import { commerce_products as products } from "../database/catalog";
import { commerce_fulfillments as jobs } from "../database/orders";
import {
  commerce_customers as customers,
  commerce_orders as orders,
} from "../database/orders";
import {
  acceptance,
  effective,
  matches,
  memberOrder,
  memberQuote,
  orderView,
  type Product,
  type Quote,
  quoteSchema,
} from "../schemas";
import { buildRoute } from "./builders";
import { lockStore } from "./catalog";
import { sandbox } from "./common";
import { audit, body, changed, type Ctx, type Db, ok } from "./common";
import { notify } from "./notices";
import { readRefunds, refundView } from "./refunds";
import { type Handler, selfService } from "./registry";
import { rolePreviews, roleHandler } from "./roles";
import { readStore } from "./settings";

export const buyer = (c: Ctx) => {
  const user = c.get("user");
  if (!user) throw new HTTPException(401);
  return user.id;
};
/** Marketplace routing is resolved by the host. A missing plugin must never redirect proceeds to the store. */
export interface Marketplace {
  destination: CheckoutDestination;
  ready: (c: Ctx, ids: number[]) => Promise<Set<number>>;
  names: (db: Db, ids: number[]) => Promise<Map<number, string>>;
  reserve: (
    c: Ctx,
    tx: Db,
    orderId: string,
    sellerId: number,
    item: Quote,
  ) => Promise<void>;
}
export type Preflight = (
  db: Db,
  userId: number,
  item: Quote,
) => Promise<boolean>;
export const quote = (
  s: NonNullable<Awaited<ReturnType<typeof readStore>>>,
  p: Product & { marketplaceSellerId?: number | null },
  sellerName?: string,
) =>
  effective(p, s.enabled).map(v =>
    quoteSchema.parse({
      productId: p.id,
      revision: p.revision,
      name: p.name,
      variant: v.name,
      days: v.days,
      amount: v.amount,
      currency: p.currency,
      source: p.source,
      version: 1,
      quantity: 1,
      seller: p.marketplaceSellerId
        ? "marketplace:" + String(p.marketplaceSellerId)
        : s.seller,
      sellerName,
      store: s.name,
      channel: s.channel,
    }),
  );
export const present = (o: typeof orders.$inferSelect) =>
  orderView.parse({ ...o, created: o.createdAt.toISOString() });
export const ownOrders = (db: Db, userId: number) =>
  db
    .select({ order: orders })
    .from(orders)
    .innerJoin(customers, eq(orders.customerId, customers.id))
    .where(eq(customers.userId, userId))
    .orderBy(desc(orders.createdAt));
export const orderRoutes = (
  allowed: Preflight,
  plan: (source: string) => string[],
  enqueue: Enqueue,
  entries: Map<string, Handler>,
  marketplace?: Marketplace,
) =>
  [
    buildRoute({
      route: {
        method: "get",
        path: "/mine",
        request: {
          query: z.object({
            source: z.string().max(180).optional(),
            product: z
              .string()
              .regex(/^[1-9]\d{0,8}$/)
              .optional(),
            history: z.literal("1").optional(),
          }),
        },
        responses: ok(
          z.object({
            offers: z.array(
              memberQuote.extend({ until: z.string().nullable() }),
            ),
            orders: z.array(
              memberOrder.extend({
                selfService: z.boolean(),
                accessPath: z.string().nullable(),
              }),
            ),
            enabled: z.boolean(),
            refunds: z.array(refundView),
            jobs: z.array(
              z.object({
                position: z.int(),
                orderId: z.string(),
                status: z.enum([
                  "pending",
                  "running",
                  "retryable",
                  "review",
                  "done",
                  "reversed",
                ]),
              }),
            ),
          }),
        ),
      },
      handler: async c => {
        c.header("Cache-Control", "private, no-store");
        const db = c.get("db"),
          id = buyer(c);
        const [s, rows] = await Promise.all([readStore(db), ownOrders(db, id)]);
        const offers: (Quote & { until: null | string })[] = [];
        const { source, product: productId, history } = c.req.valid("query");
        if (s?.enabled && !history) {
          const active = await db
            .select()
            .from(products)
            .where(
              and(
                eq(products.status, "active"),
                source ? eq(products.source, source) : undefined,
                productId ? eq(products.id, Number(productId)) : undefined,
              ),
            )
            .orderBy(products.id);
          const preview = await rolePreviews(
            db,
            id,
            active.map(p => p.source),
          );
          const names = await marketplace?.names(
            db,
            active.flatMap(p =>
              p.marketplaceSellerId ? [p.marketplaceSellerId] : [],
            ),
          );
          const ready = await marketplace?.ready(c, [...(names?.keys() ?? [])]);
          const paid = sandbox(c).length > 0;
          for (const product of active) {
            const sellerName = product.marketplaceSellerId
              ? names?.get(product.marketplaceSellerId)
              : undefined;
            if (product.marketplaceSellerId !== null && !sellerName) continue;
            const steps = plan(product.source);
            const only =
              steps.length === 1 && steps[0]
                ? entries.get(steps[0])
                : undefined;
            for (const item of quote(s, product, sellerName)) {
              if (
                item.amount &&
                (!paid ||
                  (product.marketplaceSellerId !== null &&
                    !ready?.has(product.marketplaceSellerId)))
              )
                continue;
              if (only === roleHandler) {
                // A role preview doubles as its eligibility check.
                const until = preview(item);
                if (until) offers.push({ ...item, until });
              } else if (await allowed(db, id, item)) {
                offers.push({ ...item, until: null });
              }
            }
          }
        }
        const ids = rows.map(r => r.order.id);
        const [receipts, refunds] = await Promise.all([
          ids.length
            ? db
                .select({
                  position: jobs.position,
                  orderId: jobs.orderId,
                  status: jobs.status,
                })
                .from(jobs)
                .where(inArray(jobs.orderId, ids))
            : [],
          readRefunds(db, ids),
        ]);
        return c.json(
          {
            offers: offers.map(item => ({
              ...memberQuote.parse(item),
              until: item.until,
            })),
            enabled: s?.enabled ?? false,
            jobs: receipts,
            refunds,
            orders: rows.map(({ order }) => ({
              ...memberOrder.parse(present(order)),
              accessPath:
                order.actions
                  .map(key => entries.get(key)?.accessPath)
                  .find(
                    path =>
                      path &&
                      /^\/[a-zA-Z0-9_/-]+$/.test(path) &&
                      !path.startsWith("//"),
                  ) ?? null,
              selfService:
                order.state === "paid" && !!selfService(entries, order.actions),
            })),
          },
          200,
        );
      },
    }),
    buildRoute({
      route: {
        method: "post",
        path: "/orders",
        request: { body: body(acceptance) },
        responses: ok(memberOrder),
      },
      handler: async c => {
        const id = buyer(c),
          input = c.req.valid("json");
        const result = await c.get("db").transaction(async tx => {
          const s = await lockStore(tx);
          await tx
            .insert(customers)
            .values({ userId: id })
            .onConflictDoNothing();
          const [customer] = await tx
            .select()
            .from(customers)
            .where(eq(customers.userId, id));
          if (!customer) throw new HTTPException(409);
          const [prior] = await tx
            .select()
            .from(orders)
            .where(
              and(
                eq(orders.customerId, customer.id),
                eq(orders.key, input.key),
              ),
            );
          if (prior) {
            if (!matches(prior.item, input)) throw new HTTPException(409);
            return { order: prior, fresh: false };
          }
          const [product] = await tx
            .select()
            .from(products)
            .where(eq(products.id, input.productId));
          const sellerId = product?.marketplaceSellerId;
          const sellerName = sellerId
            ? (await marketplace?.names(tx, [sellerId]))?.get(sellerId)
            : undefined;
          if (sellerId != null && (!sellerName || !marketplace))
            throw new HTTPException(409);
          const item =
            s &&
            product &&
            quote(s, product, sellerName).find(q => matches(q, input));
          if (
            !item ||
            (item.amount > 0 && !sandbox(c).length) ||
            !(await allowed(tx, id, item))
          )
            throw new HTTPException(409);
          const [order] = await tx
            .insert(orders)
            .values({
              customerId: customer.id,
              key: input.key,
              item,
              actions: plan(item.source),
              state: item.amount ? "waiting" : "free",
              reason: item.amount ? null : "zero_price",
            })
            .returning();
          if (!order) throw new HTTPException(409);
          if (sellerId != null && marketplace)
            await marketplace.reserve(c, tx, order.id, sellerId, item);
          if (order.state === "free") await enqueue(c, tx, order);
          await audit(c, tx, "order.created", order.id);
          await notify(c, tx, id, order.id, "created", item.name);
          return { order, fresh: true };
        });
        if (result.fresh) await changed(c, "order.created", result.order.id);
        return c.json(memberOrder.parse(present(result.order)), 200);
      },
    }),
  ] as const;
