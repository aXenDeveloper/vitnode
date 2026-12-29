import { and, eq } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";

import type { ProviderRefund } from "@/lib/payments/provider";
import type { EnvVitNode } from "@/middlewares/global.middleware";

import {
  core_payment_refunds as refunds,
  core_payments as payments,
} from "@/database/payments";
type Db = Omit<EnvVitNode["Variables"]["db"], "$client">;
type Payment = typeof payments.$inferSelect;
export const remainingAmount = (
  total: number,
  rows: readonly { amount: number; status: string }[],
) =>
  rows.reduce(
    (left, r) => (r.status === "failed" ? left : left - r.amount),
    total,
  );

/** Caller supplies an open transaction. Serialize reservations per payment. */
export const reserveRefund = async (
  tx: Db,
  pluginId: string,
  paymentId: string,
  key: string,
  amount: number,
) => {
  const [payment] = await tx
    .select()
    .from(payments)
    .where(
      and(
        eq(payments.id, paymentId),
        eq(payments.pluginId, pluginId),
        eq(payments.status, "succeeded"),
      ),
    )
    .for("update");
  if (!payment || !payment.checkoutId) throw new HTTPException(409);
  const rows = await tx
    .select()
    .from(refunds)
    .where(eq(refunds.paymentId, paymentId));
  const prior = rows.find(r => r.key === key);
  if (prior && prior.amount === amount) return prior;
  if (
    prior ||
    !Number.isSafeInteger(amount) ||
    amount <= 0 ||
    amount > remainingAmount(payment.amount, rows)
  )
    throw new HTTPException(409);
  const [created] = await tx
    .insert(refunds)
    .values({ key, amount, paymentId, status: "pending" })
    .onConflictDoNothing()
    .returning();
  if (!created) throw new HTTPException(409);
  return created;
};

/** Only import results listed for this exact checkout by the configured adapter. */
export const recordRefund = async (
  tx: Db,
  payment: Payment,
  result: ProviderRefund,
) => {
  if (
    result.currency !== payment.currency ||
    !result.id ||
    result.amount <= 0 ||
    result.amount > payment.amount
  )
    throw new HTTPException(409);
  await tx
    .select({ id: payments.id })
    .from(payments)
    .where(eq(payments.id, payment.id))
    .for("update");
  const rows = await tx
    .select()
    .from(refunds)
    .where(eq(refunds.paymentId, payment.id));
  const row =
    rows.find(r => r.providerRefundId === result.id) ??
    rows.find(r => r.key === result.key);
  if (row) {
    if (
      row.amount !== result.amount ||
      (row.providerRefundId && row.providerRefundId !== result.id)
    )
      throw new HTTPException(409);
    if (row.status !== "pending") return row;
    const [saved] = await tx
      .update(refunds)
      .set({ providerRefundId: result.id, status: result.status })
      .where(eq(refunds.id, row.id))
      .returning();
    return saved;
  }
  const [external] = await tx
    .insert(refunds)
    .values({
      paymentId: payment.id,
      key: "external:" + payment.id + ":" + result.id,
      providerRefundId: result.id,
      external: true,
      amount: result.amount,
      status: result.status,
    })
    .returning();
  return external;
};
