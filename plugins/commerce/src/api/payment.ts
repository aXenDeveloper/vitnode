import { z } from "@hono/zod-openapi";
import { core_payments as payments } from "@vitnode/api/database/payments";
import {
  PAYMENT_ERROR_STATUS,
  PaymentError,
} from "@vitnode/api/lib/payments/errors";
import { and, eq, isNull, or } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";

import type { Db } from "./common";
import type { Enqueue } from "./fulfillment";

import {
  commerce_customers as customers,
  commerce_orders as orders,
  commerce_order_settlements as settlements,
} from "../database/orders";
import { manifest } from "../manifest.gen";
import { settlementState } from "../settlement";
import { buildQueueTask, buildRoute } from "./builders";
import { audit, body, changed, ok, sandbox } from "./common";
import { notify } from "./notices";
import { buyer, type Preflight } from "./orders";
import { readStore } from "./settings";

export const paymentTask = (enqueue: Enqueue) =>
  buildQueueTask({
    name: "payment-succeeded",
    payload: z.object({ paymentId: z.uuid() }),
    maxAttempts: 10,
    handler: async (c, { paymentId }) => {
      const result = await c.get("db").transaction(async tx => {
        const [payment] = await tx
          .select()
          .from(payments)
          .where(
            and(
              eq(payments.id, paymentId),
              eq(payments.pluginId, manifest.id),
              eq(payments.status, "succeeded"),
            ),
          );
        if (!payment) throw new Error("Missing confirmed payment");
        const id = z.uuid().parse(payment.reference.slice(6));
        const [row] = await tx
          .select({ order: orders, userId: customers.userId })
          .from(orders)
          .innerJoin(customers, eq(customers.id, orders.customerId))
          .where(eq(orders.id, id))
          .for("update", { of: orders });
        if (!row) throw new Error("Missing order");
        const status = settlementState(payment, row.order, row.userId);
        const [created] = await tx
          .insert(settlements)
          .values({ paymentId, orderId: id, status })
          .onConflictDoNothing()
          .returning();
        if (!created) return;
        if (status === "accepted")
          await tx
            .update(orders)
            .set({ state: "paid" })
            .where(eq(orders.id, id));
        if (status === "accepted") await enqueue(c, tx, row.order);
        await audit(c, tx, "settlement." + status, id);
        if (status === "accepted" && row.userId)
          await notify(c, tx, row.userId, id, "paid", row.order.item.name);
        return created;
      });
      if (result)
        await changed(c, "settlement." + result.status, result.orderId);
    },
  });
/** Resolve the immutable order split. A missing marketplace route must never charge the store. */
export type CheckoutDestination = (
  db: Db,
  orderId: string,
) => Promise<{
  accountId: string | null;
  fee: number;
  providerId: string;
} | null>;

export const checkoutRoute = (
  allowed: Preflight,
  destination?: CheckoutDestination,
) =>
  buildRoute({
    route: {
      method: "post",
      path: "/checkout",
      request: { body: body(z.object({ id: z.uuid(), refresh: z.boolean() })) },
      responses: ok(z.object({ url: z.string().nullable() })),
    },
    handler: async c => {
      const db = c.get("db"),
        model = c.get("payments"),
        userId = buyer(c),
        { id, refresh } = c.req.valid("json");
      const [row] = await db
        .select({ order: orders })
        .from(orders)
        .innerJoin(customers, eq(orders.customerId, customers.id))
        .where(and(eq(orders.id, id), eq(customers.userId, userId)));
      if (!row || row.order.state !== "waiting") throw new HTTPException(404);
      const reference = "order:" + id,
        { item, providerId } = row.order;
      const attempts = await model.listByReference(reference);
      const open = attempts.find(
        a => a.status === "pending" || a.status === "processing",
      );
      try {
        if (refresh || attempts.some(a => a.status === "succeeded")) {
          if (open)
            await model.getForUser({
              paymentId: open.id,
              userId,
              refresh: true,
            });
          return c.json({ url: null }, 200);
        }
        const market = item.seller.startsWith("marketplace:");
        const split = market ? await destination?.(db, id) : null;
        if (market && !split) throw new HTTPException(409);
        const provider = sandbox(c).find(
          p =>
            (!providerId ||
              (p.id === providerId && p.type === row.order.providerType)) &&
            (!split ||
              (p.id === split.providerId &&
                (split.accountId === null
                  ? p.type === "fake"
                  : !!split.accountId && !!p.connect))),
        );
        if (
          !provider ||
          !(await readStore(db))?.enabled ||
          !(await allowed(db, userId, item))
        )
          throw new HTTPException(409);
        const [pinned] = await db
          .update(orders)
          .set({ providerId: provider.id, providerType: provider.type })
          .where(
            and(
              eq(orders.id, id),
              eq(orders.state, "waiting"),
              or(
                isNull(orders.providerId),
                and(
                  eq(orders.providerId, provider.id),
                  eq(orders.providerType, provider.type),
                ),
              ),
            ),
          )
          .returning();
        if (!pinned) throw new HTTPException(409);
        const attempt = await model.createCheckout({
          providerId: provider.id,
          ...(split?.accountId
            ? { destination: { accountId: split.accountId, fee: split.fee } }
            : {}),
          amount: item.amount,
          currency: item.currency,
          userId,
          description: item.name + " · " + item.variant,
          reference,
          singlePayment: true,
          cancelPath: "/commerce/orders?cancelled=1",
          successPath: "/commerce/orders?return=1",
        });
        return c.json({ url: attempt.redirectUrl }, 200);
      } catch (error) {
        if (error instanceof PaymentError)
          throw new HTTPException(PAYMENT_ERROR_STATUS[error.code]);
        throw error;
      }
    },
  });
