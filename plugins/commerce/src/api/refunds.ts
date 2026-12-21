import { z } from "@hono/zod-openapi";
import {
  core_payments as payments,
  core_payment_refunds as refunds,
} from "@vitnode/api/database/payments";
import { buildCron } from "@vitnode/api/lib/cron";
import { recordRefund, reserveRefund } from "@vitnode/api/models/refunds";
import { and, eq, inArray, ne } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";

import type { Handler } from "./registry";

import {
  commerce_refunds as allocations,
  commerce_customers as customers,
  commerce_fulfillments as jobs,
  commerce_orders as orders,
  commerce_order_settlements as settlements,
} from "../database/orders";
import { manifest } from "../manifest.gen";
import { admin } from "../staff-permissions";
import { buildQueueTask, buildRoute } from "./builders";
import { audit, body, changed, type Db, ok, sandbox } from "./common";
import { notify } from "./notices";

export const refundView = z.object({
  id: z.string(),
  orderId: z.string(),
  amount: z.number(),
  external: z.boolean(),
  status: z.enum(["pending", "succeeded", "failed"]),
  correction: z.enum(["pending", "review", "reversed"]),
});
export const readRefunds = async (db: Db, ids: string[]) =>
  ids.length
    ? await db
        .select({
          id: refunds.id,
          orderId: allocations.orderId,
          amount: refunds.amount,
          status: refunds.status,
          external: refunds.external,
          correction: allocations.correction,
        })
        .from(allocations)
        .innerJoin(refunds, eq(refunds.id, allocations.refundId))
        .where(inArray(allocations.orderId, ids))
    : [];
const load = async (db: Db, id: string) => {
  const [row] = await db
    .select({ order: orders, userId: customers.userId, payment: payments })
    .from(orders)
    .innerJoin(customers, eq(customers.id, orders.customerId))
    .innerJoin(
      settlements,
      and(
        eq(settlements.orderId, orders.id),
        eq(settlements.status, "accepted"),
      ),
    )
    .innerJoin(payments, eq(payments.id, settlements.paymentId))
    .where(
      and(
        eq(orders.id, id),
        eq(orders.state, "paid"),
        eq(payments.status, "succeeded"),
        eq(payments.pluginId, manifest.id),
      ),
    );
  if (
    !row ||
    row.payment.reference !== "order:" + id ||
    !row.payment.checkoutId ||
    row.payment.providerId !== row.order.providerId
  )
    throw new HTTPException(409);
  return { ...row, checkoutId: row.payment.checkoutId };
};
export const refundModule = (entries: Map<string, Handler>) => {
  const task = buildQueueTask({
    name: "sync-refunds",
    payload: z.object({ orderId: z.uuid() }),
    handler: async (c, { orderId }) => {
      const db = c.get("db"),
        { order, userId, payment, checkoutId } = await load(db, orderId);
      const adapter = sandbox(c).find(
        p => p.id === payment.providerId && p.type === payment.providerType,
      )?.refunds;
      if (!adapter) throw new Error("Refund adapter unavailable");
      // Read back first, including refunds made outside AdminCP and lost responses.
      const remote = await adapter.list(checkoutId);
      for (const result of remote)
        await db.transaction(async tx => {
          const saved = await recordRefund(tx, payment, result);
          if (saved)
            await tx
              .insert(allocations)
              .values({ orderId, refundId: saved.id })
              .onConflictDoNothing();
        });
      const pending = await db
        .select()
        .from(refunds)
        .where(
          and(eq(refunds.paymentId, payment.id), eq(refunds.status, "pending")),
        );
      for (const row of pending) {
        if (row.providerRefundId || row.external) continue;
        if (Date.now() - row.createdAt.getTime() > 23 * 3600000) {
          await db
            .update(allocations)
            .set({ correction: "review" })
            .where(eq(allocations.refundId, row.id));
          continue;
        }
        const result = await adapter.create({
          checkoutId,
          key: row.key,
          amount: row.amount,
        });
        if (result.key !== row.key || result.amount !== row.amount)
          throw new Error("Unmatched refund");
        await db.transaction(async tx => {
          await recordRefund(tx, payment, result);
        });
      }
      const completed = await readRefunds(db, [orderId]);
      for (const refund of completed) {
        if (refund.status !== "succeeded" || refund.correction !== "pending")
          continue;
        const [job] = await db
          .select()
          .from(jobs)
          .where(eq(jobs.orderId, orderId));
        const reverse = job && entries.get(job.action)?.reverse;
        const reversed = !!(
          userId &&
          userId === payment.userId &&
          refund.amount === payment.amount &&
          order.actions.length === 1 &&
          job?.status === "done" &&
          reverse &&
          (await reverse(c, { item: order.item, userId, key: job.key }))
        );
        await db.transaction(async tx => {
          const [updated] = await tx
            .update(allocations)
            .set({ correction: reversed ? "reversed" : "review" })
            .where(
              and(
                eq(allocations.refundId, refund.id),
                eq(allocations.correction, "pending"),
              ),
            )
            .returning();
          if (!updated) return;
          if (reversed && job)
            await tx
              .update(jobs)
              .set({ status: "reversed", updatedAt: new Date() })
              .where(eq(jobs.key, job.key));
          await audit(c, tx, "refund." + updated.correction, refund.id);
          if (userId)
            await notify(c, tx, userId, refund.id, "refunded", order.item.name);
        });
        await changed(c, "refund.confirmed", orderId);
      }
    },
  });
  const cron = buildCron({
    name: "refund-reconciliation",
    schedule: "*/10 * * * *",
    handler: async c => {
      const db = c.get("db");
      const pending = await db
        .select({ orderId: allocations.orderId })
        .from(allocations)
        .innerJoin(refunds, eq(refunds.id, allocations.refundId))
        .where(
          and(
            eq(allocations.correction, "pending"),
            ne(refunds.status, "failed"),
          ),
        )
        .limit(100);
      for (const { orderId } of pending)
        await c
          .get("queue")
          .dispatch(
            task,
            { orderId },
            { dedupeKey: "sync-refunds:" + orderId },
          );
    },
  });
  const route = buildRoute({
    adminStaffPermission: admin.canRefund,
    route: {
      method: "post",
      path: "/refund",
      request: {
        body: body(
          z.object({
            id: z.uuid(),
            key: z.uuid(),
            amount: z.int().nonnegative(),
          }),
        ),
      },
      responses: ok(z.object({ queued: z.boolean() })),
    },
    handler: async c => {
      const { id, key, amount } = c.req.valid("json");
      await c.get("db").transaction(async tx => {
        const { payment } = await load(tx, id);
        if (
          !sandbox(c).some(
            p =>
              p.id === payment.providerId &&
              p.type === payment.providerType &&
              p.refunds,
          )
        )
          throw new HTTPException(409);
        if (amount) {
          const record = await reserveRefund(
            tx,
            manifest.id,
            payment.id,
            "refund:" + key,
            amount,
          );
          await tx
            .insert(allocations)
            .values({ orderId: id, refundId: record.id })
            .onConflictDoNothing();
          await audit(c, tx, "refund.requested", record.id);
        }
        await c
          .get("queue")
          .dispatch(
            task,
            { orderId: id },
            { tx, dedupeKey: "sync-refunds:" + id },
          );
      });
      return c.json({ queued: true }, 200);
    },
  });
  return { task, cron, route };
};
