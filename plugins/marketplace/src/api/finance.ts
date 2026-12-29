import { z } from "@hono/zod-openapi";
import {
  commerce_orders as orders,
  commerce_customers as customers,
} from "@vitnode/commerce/database/orders";
import { and, asc, desc, eq, ne } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";

import { commissions, disputes, payouts, splits } from "../database/finance";
import { sellers } from "../database/sellers";
import { staffPermissions } from "../staff-permissions";
import { buildRoute } from "./builders";
import {
  body,
  type Db,
  member,
  ok,
  sellerAccess,
  write,
  written,
} from "./common";
import { disputeView, ledger } from "./ledger";
import { idString } from "./seller-policy";
const id = z.int().positive().max(2147483647);
const orderId = z.uuid();
const money = z.int();
const bps = z.int().min(0).max(10000);
const currency = z.string().regex(/^[A-Z]{3}$/);
const message = z.string().trim().min(1).max(500);
const dispute = z.object({
  id,
  orderId,
  reason: z.string(),
  reply: z.string(),
  resolution: z.string(),
  status: z.enum(["open", "resolved"]),
  created: z.string(),
});
const sale = z.object({
  orderId,
  name: z.string(),
  currency,
  amount: money,
  refunded: money,
  fee: money,
  bps,
  automatic: z.boolean(),
  held: z.boolean(),
  created: z.string(),
});
const overview = z.object({
  defaultBps: bps,
  overrideBps: bps.nullable(),
  balances: z.array(
    z.object({
      currency,
      gross: money,
      refunded: money,
      fees: money,
      available: money,
      pending: money,
      paid: money,
      held: money,
    }),
  ),
  sales: z.array(sale),
  payouts: z.array(
    z.object({
      id,
      currency,
      amount: money,
      status: z.enum(["requested", "paid", "rejected"]),
      reference: z.string(),
      created: z.string(),
    }),
  ),
  disputes: z.array(dispute),
});
const read = {
  method: "get",
  path: "/finance",
  request: { query: z.object({ sellerId: idString }) },
  responses: ok(overview),
} as const;
const lock = async (tx: Db, sellerId: number) => {
  const [row] = await tx
    .select()
    .from(sellers)
    .where(eq(sellers.id, sellerId))
    .for("update");
  if (!row) throw new HTTPException(404);
  return row;
};
const available = async (tx: Db, sellerId: number, unit: string) =>
  (await ledger(tx, sellerId)).balances.find(b => b.currency === unit)
    ?.available ?? 0;

export const financeRoutes = [
  buildRoute({
    route: read,
    handler: async c => {
      const db = c.get("db"),
        sellerId = Number(c.req.valid("query").sellerId);
      await sellerAccess(db, member(c), sellerId, "finance");
      return c.json(await ledger(db, sellerId), 200);
    },
  }),
  buildRoute({
    route: {
      method: "post",
      path: "/payout",
      request: {
        body: body(
          z
            .object({
              sellerId: id,
              key: z.uuid(),
              currency,
              amount: z.int().min(1).max(99999999),
            })
            .strict(),
        ),
      },
      responses: written,
    },
    handler: async c => {
      const input = c.req.valid("json"),
        userId = member(c);
      return c.json(
        await write(c, "payout.requested", async tx => {
          const seller = await lock(tx, input.sellerId);
          await sellerAccess(tx, userId, seller.id, "finance");
          if (seller.status !== "verified") throw new HTTPException(403);
          const [prior] = await tx
            .select()
            .from(payouts)
            .where(
              and(eq(payouts.sellerId, seller.id), eq(payouts.key, input.key)),
            );
          if (prior) {
            if (
              prior.amount !== input.amount ||
              prior.currency !== input.currency
            )
              throw new HTTPException(409);
            return { replay: prior.id };
          }
          if ((await available(tx, seller.id, input.currency)) < input.amount)
            throw new HTTPException(409);
          const [row] = await tx
            .insert(payouts)
            .values({ ...input, requestedBy: userId })
            .returning();
          if (!row) throw new HTTPException(409);
          return row.id;
        }),
        200,
      );
    },
  }),
  buildRoute({
    route: {
      method: "get",
      path: "/purchases",
      responses: ok(
        z.object({
          items: z.array(
            z.object({
              orderId,
              seller: z.string(),
              name: z.string(),
              currency,
              amount: money,
              dispute: dispute.nullable(),
            }),
          ),
        }),
      ),
    },
    handler: async c => {
      const userId = member(c);
      const rows = await c
        .get("db")
        .select({ orderId: orders.id, item: orders.item, dispute: disputes })
        .from(splits)
        .innerJoin(orders, eq(orders.id, splits.orderId))
        .innerJoin(customers, eq(customers.id, orders.customerId))
        .leftJoin(disputes, eq(disputes.orderId, orders.id))
        .where(and(eq(customers.userId, userId), ne(orders.state, "waiting")))
        .orderBy(desc(orders.createdAt));
      return c.json(
        {
          items: rows.map(r => ({
            orderId: r.orderId,
            seller: r.item.sellerName ?? r.item.seller,
            name: r.item.name,
            currency: r.item.currency,
            amount: r.item.amount,
            dispute: r.dispute ? disputeView(r.dispute) : null,
          })),
        },
        200,
      );
    },
  }),
  buildRoute({
    route: {
      method: "post",
      path: "/dispute",
      request: { body: body(z.object({ orderId, reason: message }).strict()) },
      responses: written,
    },
    handler: async c => {
      const input = c.req.valid("json"),
        userId = member(c);
      return c.json(
        await write(c, "dispute.opened", async tx => {
          const [purchase] = await tx
            .select({ sellerId: splits.sellerId })
            .from(splits)
            .innerJoin(orders, eq(orders.id, splits.orderId))
            .innerJoin(customers, eq(customers.id, orders.customerId))
            .where(
              and(
                eq(orders.id, input.orderId),
                eq(customers.userId, userId),
                ne(orders.state, "waiting"),
              ),
            );
          if (!purchase) throw new HTTPException(404);
          await lock(tx, purchase.sellerId);
          const [row] = await tx
            .insert(disputes)
            .values(input)
            .onConflictDoNothing()
            .returning();
          if (!row) throw new HTTPException(409);
          return row.id;
        }),
        200,
      );
    },
  }),
  buildRoute({
    route: {
      method: "post",
      path: "/reply",
      request: { body: body(z.object({ id, reply: message }).strict()) },
      responses: written,
    },
    handler: async c => {
      const { id, reply } = c.req.valid("json"),
        userId = member(c);
      return c.json(
        await write(c, "dispute.replied", async tx => {
          const [row] = await tx
            .select({ sellerId: splits.sellerId })
            .from(disputes)
            .innerJoin(splits, eq(splits.orderId, disputes.orderId))
            .where(eq(disputes.id, id));
          if (!row) throw new HTTPException(404);
          await sellerAccess(tx, userId, row.sellerId, "finance");
          const [result] = await tx
            .update(disputes)
            .set({ reply })
            .where(and(eq(disputes.id, id), eq(disputes.status, "open")))
            .returning();
          if (!result) throw new HTTPException(409);
          return id;
        }),
        200,
      );
    },
  }),
] as const;

const adminStaffPermission = staffPermissions.admin.finance.canManage;
export const adminFinanceRoutes = [
  buildRoute({
    adminStaffPermission,
    route: {
      method: "get",
      path: "/payees",
      responses: ok(
        z.object({ items: z.array(z.object({ id, name: z.string() })) }),
      ),
    },
    handler: async c =>
      c.json(
        {
          items: await c
            .get("db")
            .select({ id: sellers.id, name: sellers.name })
            .from(sellers)
            .orderBy(asc(sellers.name)),
        },
        200,
      ),
  }),
  buildRoute({
    adminStaffPermission,
    route: read,
    handler: async c =>
      c.json(
        await ledger(c.get("db"), Number(c.req.valid("query").sellerId)),
        200,
      ),
  }),
  buildRoute({
    adminStaffPermission,
    route: {
      method: "post",
      path: "/payout",
      request: {
        body: body(
          z
            .object({
              id,
              status: z.enum(["paid", "rejected"]),
              reference: message,
            })
            .strict(),
        ),
      },
      responses: written,
    },
    handler: async c => {
      const { id, status, reference } = c.req.valid("json");
      return c.json(
        await write(c, "payout." + status, async tx => {
          const [row] = await tx
            .select()
            .from(payouts)
            .where(eq(payouts.id, id));
          if (!row) throw new HTTPException(404);
          const seller = await lock(tx, row.sellerId);
          if (status === "paid") {
            if (
              seller.status !== "verified" ||
              (await available(tx, row.sellerId, row.currency)) < 0
            )
              throw new HTTPException(409);
            const [used] = await tx
              .select({ id: payouts.id })
              .from(payouts)
              .where(
                and(
                  eq(payouts.status, "paid"),
                  eq(payouts.reference, reference),
                ),
              );
            if (used) throw new HTTPException(409);
          }
          const [saved] = await tx
            .update(payouts)
            .set({ status, reference, processedAt: new Date() })
            .where(and(eq(payouts.id, id), eq(payouts.status, "requested")))
            .returning();
          if (!saved) throw new HTTPException(409);
          return id;
        }),
        200,
      );
    },
  }),
  buildRoute({
    adminStaffPermission,
    route: {
      method: "post",
      path: "/commission",
      request: {
        body: body(
          z.object({ sellerId: id.nullable(), bps: bps.nullable() }).strict(),
        ),
      },
      responses: written,
    },
    handler: async c => {
      const { sellerId, bps } = c.req.valid("json");
      return c.json(
        await write(c, "commission.updated", async tx => {
          if (sellerId !== null) await lock(tx, sellerId);
          if (bps === null) {
            if (sellerId === null) throw new HTTPException(400);
            await tx
              .delete(commissions)
              .where(eq(commissions.sellerId, sellerId));
          } else {
            await tx
              .insert(commissions)
              .values({ sellerId, bps })
              .onConflictDoUpdate({
                target: commissions.sellerId,
                set: { bps },
              });
          }
          return sellerId ?? 0;
        }),
        200,
      );
    },
  }),
  buildRoute({
    adminStaffPermission,
    route: {
      method: "post",
      path: "/resolve",
      request: { body: body(z.object({ id, resolution: message }).strict()) },
      responses: written,
    },
    handler: async c => {
      const { id, resolution } = c.req.valid("json");
      return c.json(
        await write(c, "dispute.resolved", async tx => {
          const [row] = await tx
            .update(disputes)
            .set({ resolution, status: "resolved", resolvedAt: new Date() })
            .where(and(eq(disputes.id, id), eq(disputes.status, "open")))
            .returning();
          if (!row) throw new HTTPException(409);
          return id;
        }),
        200,
      );
    },
  }),
] as const;
