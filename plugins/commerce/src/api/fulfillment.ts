import { z } from "@hono/zod-openapi";
import { core_users } from "@vitnode/api/database/users";
import { buildCron } from "@vitnode/api/lib/cron";
import { and, desc, eq, inArray, lt, sql } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";

import {
  commerce_customers as customers,
  commerce_fulfillments as jobs,
  commerce_orders as orders,
  commerce_order_settlements as settlements,
} from "../database/orders";
import { orderView } from "../schemas";
import { admin } from "../staff-permissions";
import { buildQueueTask, buildRoute } from "./builders";
import { audit, body, changed, type Ctx, type Db, ok } from "./common";
import { present } from "./orders";
import { readRefunds, refundView } from "./refunds";
import { executeAction, type Handler, registry } from "./registry";

const status = z.enum([
  "pending",
  "running",
  "done",
  "retryable",
  "review",
  "reversed",
]);
export const jobView = z.object({
  key: z.string(),
  orderId: z.string(),
  action: z.string(),
  attempts: z.array(z.string()),
  receipt: z.string().nullable(),
  status,
});
const stale = () => new Date(Date.now() - 15 * 60 * 1000);
export type Enqueue = (
  c: Ctx,
  tx: Db,
  order: typeof orders.$inferSelect,
) => Promise<void>;
export const fulfillment = (handlers: Handler[]) => {
  const { entries, plan, allowed, available } = registry(handlers);
  const task = buildQueueTask({
    name: "fulfill",
    payload: z.object({ key: z.string() }),
    maxAttempts: 5,
    handler: async (c, { key }) => {
      const db = c.get("db");
      const claim = await db.transaction(async tx => {
        const [job] = await tx
          .select()
          .from(jobs)
          .where(eq(jobs.key, key))
          .for("update");
        if (!job || ["done", "reversed", "review"].includes(job.status)) return;
        const [row] = await tx
          .select({ order: orders, userId: customers.userId })
          .from(orders)
          .innerJoin(customers, eq(customers.id, orders.customerId))
          .where(eq(orders.id, job.orderId));
        if (
          !row ||
          row.order.state === "waiting" ||
          (await readRefunds(tx, [job.orderId])).some(
            r => r.status !== "failed",
          ) ||
          row.order.actions[job.position] !== job.action ||
          !row.userId ||
          !entries.has(job.action)
        ) {
          await tx
            .update(jobs)
            .set({ status: "review", updatedAt: new Date() })
            .where(eq(jobs.key, key));
          return;
        }
        const attempts = [...job.attempts, new Date().toISOString()];
        await tx
          .update(jobs)
          .set({ status: "running", attempts, updatedAt: new Date() })
          .where(eq(jobs.key, key));
        return {
          op: { item: row.order.item, key, userId: row.userId },
          action: job.action,
          count: attempts.length,
        };
      });
      if (!claim) return;
      try {
        const receipt = await executeAction(
          entries.get(claim.action),
          c,
          claim.op,
        );
        await db.transaction(async tx => {
          await tx
            .update(jobs)
            .set({ status: "done", receipt, updatedAt: new Date() })
            .where(and(eq(jobs.key, key), eq(jobs.status, "running")));
          await audit(c, tx, "fulfillment.done", key);
        });
      } catch (error) {
        const review = claim.count % 5 === 0;
        await db
          .update(jobs)
          .set({
            status: review ? "review" : "retryable",
            updatedAt: new Date(),
          })
          .where(and(eq(jobs.key, key), eq(jobs.status, "running")));
        if (!review) throw error;
        return;
      }
      await changed(c, "fulfillment.done", key);
    },
  });
  const dispatch = async (c: Ctx, tx: Db, key: string) =>
    await c
      .get("queue")
      .dispatch(task, { key }, { tx, dedupeKey: "fulfill:" + key });
  const enqueue: Enqueue = async (c, tx, o) => {
    for (const [position, action] of o.actions.entries()) {
      const key = o.id + ":" + String(position);
      const [created] = await tx
        .insert(jobs)
        .values({ key, position, orderId: o.id, action })
        .onConflictDoNothing()
        .returning();
      if (created) await dispatch(c, tx, key);
    }
  };
  const repair = buildCron({
    name: "repair-fulfillment",
    schedule: "*/5 * * * *",
    handler: async c => {
      const db = c.get("db");
      const missing = await db
        .select()
        .from(orders)
        .where(
          and(
            inArray(orders.state, ["free", "paid"]),
            sql`jsonb_array_length(${orders.actions}) > (select count(*) from ${jobs} where ${jobs.orderId} = ${orders.id})`,
          ),
        )
        .limit(100);
      for (const o of missing)
        await db.transaction(async tx => enqueue(c, tx, o));
      const staleJobs = await db
        .select()
        .from(jobs)
        .where(
          and(
            inArray(jobs.status, ["pending", "running", "retryable"]),
            lt(jobs.updatedAt, stale()),
          ),
        )
        .limit(100);
      for (const job of staleJobs) await dispatch(c, db, job.key);
    },
  });
  const routes = [
    buildRoute({
      adminStaffPermission: admin.canOrders,
      route: {
        method: "get",
        path: "/orders",
        responses: ok(
          z.object({
            orders: z.array(orderView.extend({ customerId: z.number() })),
            jobs: z.array(jobView),
            customers: z.array(
              z.object({
                id: z.int(),
                userId: z.int().nullable(),
                name: z.string().nullable(),
              }),
            ),
            settlements: z.array(
              z.object({
                orderId: z.string(),
                paymentId: z.string(),
                status: z.enum(["overpaid", "accepted", "review"]),
              }),
            ),
            refunds: z.array(refundView),
          }),
        ),
      },
      handler: async c => {
        const db = c.get("db");
        const rows = await db
          .select()
          .from(orders)
          .orderBy(desc(orders.createdAt));
        const [records, directory, receipts] = await Promise.all([
          db.select().from(jobs),
          db
            .select({
              id: customers.id,
              userId: customers.userId,
              name: core_users.name,
            })
            .from(customers)
            .leftJoin(core_users, eq(core_users.id, customers.userId)),
          db
            .select({
              orderId: settlements.orderId,
              paymentId: settlements.paymentId,
              status: settlements.status,
            })
            .from(settlements),
        ]);
        return c.json(
          {
            orders: rows.map(o => ({
              ...present(o),
              customerId: o.customerId,
            })),
            customers: directory,
            settlements: receipts,
            jobs: records.map(j => jobView.parse(j)),
            refunds: await readRefunds(
              db,
              rows.map(o => o.id),
            ),
          },
          200,
        );
      },
    }),
    buildRoute({
      adminStaffPermission: admin.canOrders,
      route: {
        method: "post",
        path: "/retry",
        request: { body: body(z.object({ key: z.string() })) },
        responses: ok(z.object({ queued: z.boolean() })),
      },
      handler: async c => {
        const { key } = c.req.valid("json");
        await c.get("db").transaction(async tx => {
          const [job] = await tx
            .update(jobs)
            .set({ status: "pending", updatedAt: new Date() })
            .where(
              and(
                eq(jobs.key, key),
                inArray(jobs.status, ["review", "retryable"]),
              ),
            )
            .returning();
          if (!job) throw new HTTPException(409);
          await dispatch(c, tx, key);
          await audit(c, tx, "fulfillment.retry", key);
        });
        return c.json({ queued: true }, 200);
      },
    }),
  ] as const;
  return { entries, plan, allowed, available, enqueue, task, repair, routes };
};
