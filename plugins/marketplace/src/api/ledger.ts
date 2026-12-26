import { core_payment_refunds as refunds } from "@vitnode/api/database/payments";
import {
  commerce_orders as orders,
  commerce_order_settlements as settlements,
  commerce_fulfillments as jobs,
} from "@vitnode/commerce/database/orders";
import { and, desc, eq, ne, sql } from "drizzle-orm";

import type { Db } from "./common";

import { rates } from "../commerce";
import { disputes, payouts, splits } from "../database/finance";
import { balances, commission } from "./commission";

export const disputeView = (d: typeof disputes.$inferSelect) => ({
  id: d.id,
  orderId: d.orderId,
  status: d.status,
  reason: d.reason,
  reply: d.reply,
  resolution: d.resolution,
  created: d.createdAt.toISOString(),
});

/** Read only accepted settlements. Never attribute overpayment refunds to the seller. */
export const ledger = async (db: Db, sellerId: number) => {
  const [terms, rows, withdrawals] = await Promise.all([
    rates(db, sellerId),
    db
      .select({
        orderId: orders.id,
        item: orders.item,
        created: orders.createdAt,
        accountId: splits.accountId,
        bps: splits.bps,
        dispute: disputes,
        refunded:
          sql<number>`coalesce((select sum("amount") from ${refunds} where "paymentId"=${settlements.paymentId} and "status"='succeeded'),0)`.mapWith(
            Number,
          ),
        locked: sql<boolean>`exists(select 1 from ${refunds} where "paymentId"=${settlements.paymentId} and "status"='pending') or exists(select 1 from ${jobs} where "orderId"=${orders.id} and "status" not in ('done','reversed'))`,
      })
      .from(splits)
      .innerJoin(orders, eq(orders.id, splits.orderId))
      .leftJoin(
        settlements,
        and(
          eq(settlements.orderId, orders.id),
          eq(settlements.status, "accepted"),
        ),
      )
      .leftJoin(disputes, eq(disputes.orderId, orders.id))
      .where(and(eq(splits.sellerId, sellerId), ne(orders.state, "waiting")))
      .orderBy(desc(orders.createdAt)),
    db
      .select()
      .from(payouts)
      .where(eq(payouts.sellerId, sellerId))
      .orderBy(desc(payouts.id)),
  ]);
  const sales = rows.map(
    ({ orderId, item, created, accountId, bps, dispute, refunded, locked }) => {
      const returned = Math.min(refunded, item.amount);
      return {
        orderId,
        name: item.name,
        amount: item.amount,
        currency: item.currency,
        created: created.toISOString(),
        bps,
        fee: commission(item.amount - returned, bps),
        refunded: returned,
        automatic: accountId !== null,
        held: locked || dispute?.status === "open",
      };
    },
  );
  return {
    ...terms,
    balances: balances(sales, withdrawals),
    sales,
    payouts: withdrawals.map(
      ({ id, currency, amount, status, reference, createdAt }) => ({
        id,
        currency,
        amount,
        status,
        reference,
        created: createdAt.toISOString(),
      }),
    ),
    disputes: rows.flatMap(row =>
      row.dispute ? [disputeView(row.dispute)] : [],
    ),
  };
};
