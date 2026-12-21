import { z } from "@hono/zod-openapi";
import { inArray } from "drizzle-orm";
import { and, desc, eq } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";

import type { Enqueue } from "./fulfillment";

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
import { roleExpiry } from "./roles";
import { readStore } from "./settings";

export const buyer = (c: Ctx) => {
  const user = c.get("user");
  if (!user) throw new HTTPException(401);
  return user.id;
};
export type Preflight = (
  db: Db,
  userId: number,
  item: Quote,
) => Promise<boolean>;
export const quote = (
  s: NonNullable<Awaited<ReturnType<typeof readStore>>>,
  p: Product,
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
      seller: s.seller,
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
) =>
  [
    buildRoute({
      route: {
        method: "get",
        path: "/mine",
        responses: ok(
          z.object({
            offers: z.array(
              quoteSchema.extend({ until: z.string().nullable() }),
            ),
            orders: z.array(orderView),
            enabled: z.boolean(),
            refunds: z.array(refundView),
            jobs: z.array(
              z.object({
                key: z.string(),
                orderId: z.string(),
                status: z.enum([
                  "pending",
                  "running",
                  "retryable",
                  "review",
                  "done",
                  "reversed",
                ]),
                receipt: z.string().nullable(),
              }),
            ),
          }),
        ),
      },
      handler: async c => {
        const db = c.get("db"),
          id = buyer(c);
        const [s, rows] = await Promise.all([readStore(db), ownOrders(db, id)]);
        const offers: (Quote & { until: null | string })[] = [];
        if (s?.enabled) {
          const active = await db
            .select()
            .from(products)
            .where(eq(products.status, "active"));
          for (const p of active)
            for (const item of quote(s, p))
              if (
                (item.amount === 0 || sandbox(c).length) &&
                (await allowed(db, id, item))
              )
                offers.push({ ...item, until: await roleExpiry(db, id, item) });
        }
        const ids = rows.map(r => r.order.id);
        const [receipts, refunds] = await Promise.all([
          ids.length
            ? db
                .select({
                  key: jobs.key,
                  orderId: jobs.orderId,
                  status: jobs.status,
                  receipt: jobs.receipt,
                })
                .from(jobs)
                .where(inArray(jobs.orderId, ids))
            : [],
          readRefunds(db, ids),
        ]);
        return c.json(
          {
            offers,
            enabled: s?.enabled ?? false,
            jobs: receipts,
            refunds,
            orders: rows.map(r => present(r.order)),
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
        responses: ok(orderView),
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
          const item =
            s && product && quote(s, product).find(q => matches(q, input));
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
          if (order.state === "free") await enqueue(c, tx, order);
          await audit(c, tx, "order.created", order.id);
          await notify(c, tx, id, order.id, "created", item.name);
          return { order, fresh: true };
        });
        if (result.fresh) await changed(c, "order.created", result.order.id);
        return c.json(present(result.order), 200);
      },
    }),
  ] as const;
