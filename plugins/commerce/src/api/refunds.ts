import { z } from "@hono/zod-openapi";
import {
  core_payments as payments,
  core_payment_refunds as refunds,
} from "@vitnode/api/database/payments";
import { buildCron } from "@vitnode/api/lib/cron";
import { recordRefund, reserveRefund } from "@vitnode/api/models/refunds";
import { and, eq, inArray, ne } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";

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
import { type Handler, selfService } from "./registry";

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
const memberKey = (id: string) => "member:" + id;
const load = async (db: Db, id: string, buyerId?: number) => {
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
        buyerId === undefined ? undefined : eq(customers.userId, buyerId),
        eq(orders.state, "paid"),
        eq(payments.status, "succeeded"),
        eq(payments.pluginId, manifest.id),
      ),
    );
  if (
    !row ||
    row.payment.reference !== "order:" + id ||
    !row.payment.checkoutId ||
    row.payment.providerId !== row.order.providerId ||
    row.payment.providerType !== row.order.providerType ||
    row.payment.livemode === true ||
    row.payment.currency !== row.order.item.currency.toLowerCase() ||
    row.payment.amount !== row.order.item.amount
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
      const record = async (result: Parameters<typeof recordRefund>[2]) =>
        db.transaction(async tx => {
          const saved = await recordRefund(tx, payment, result);
          if (!saved) throw new Error("Missing refund record");
          await tx
            .insert(allocations)
            .values({ orderId, refundId: saved.id })
            .onConflictDoNothing();
          if (saved.key === memberKey(orderId) && saved.status === "failed") {
            // Release access only on definitive failure, never on a lost response.
            const policy = selfService(entries, order.actions);
            if (!policy || !userId)
              throw new Error("Missing member refund handler");
            await policy.cancel(tx, {
              userId,
              item: order.item,
              key: orderId + ":0",
            });
          }
        });
      // Read back first, including refunds made outside AdminCP and lost responses.
      const remote = await adapter.list(checkoutId);
      for (const result of remote) await record(result);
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
        await record(result);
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
          job.action === order.actions[0] &&
          job.key === orderId + ":0" &&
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
  const memberRoute = buildRoute({
    route: {
      method: "post",
      path: "/request-refund",
      request: { body: body(z.object({ id: z.uuid() }).strict()) },
      responses: {
        ...ok(z.object({ queued: z.boolean() })),
        409: { description: "This order requires manual review" },
      },
    },
    handler: async c => {
      const user = c.get("user");
      if (!user) throw new HTTPException(401);
      const { id } = c.req.valid("json");
      const created = await c.get("db").transaction(async tx => {
        const { order, payment } = await load(tx, id, user.id);
        const policy = selfService(entries, order.actions);
        if (
          !policy ||
          payment.userId !== user.id ||
          !sandbox(c).some(
            p =>
              p.id === payment.providerId &&
              p.type === payment.providerType &&
              p.refunds,
          )
        )
          throw new HTTPException(409);
        // The payment row serializes staff, external and member reservations. A
        // repeated POST reuses the same reservation and cannot repeat the hold.
        const record = await reserveRefund(
          tx,
          manifest.id,
          payment.id,
          memberKey(id),
          payment.amount,
        );
        if (record.status === "failed") throw new HTTPException(409);
        const [allocation] = await tx
          .insert(allocations)
          .values({ orderId: id, refundId: record.id })
          .onConflictDoNothing()
          .returning();
        if (!allocation) return false;
        const [job] = await tx
          .select()
          .from(jobs)
          .where(
            and(
              eq(jobs.orderId, id),
              eq(jobs.status, "done"),
              eq(jobs.position, 0),
            ),
          )
          .for("update");
        if (
          !job ||
          job.key !== id + ":0" ||
          job.action !== order.actions[0] ||
          !(await policy.reserve(tx, {
            userId: user.id,
            item: order.item,
            key: job.key,
          }))
        )
          throw new HTTPException(409);
        await audit(c, tx, "refund.member_requested", record.id);
        await c
          .get("queue")
          .dispatch(
            task,
            { orderId: id },
            { tx, dedupeKey: "sync-refunds:" + id },
          );
        return true;
      });
      if (created) await changed(c, "refund.member_requested", id);
      return c.json({ queued: true }, 200);
    },
  });
  return { task, cron, route, memberRoute };
};
