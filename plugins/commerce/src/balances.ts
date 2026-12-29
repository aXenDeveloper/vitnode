interface Entry {
  id: string;
  item: { amount: number; currency: string };
  state: string;
}
interface Refund {
  amount: number;
  orderId: string;
  status: string;
}
export const balances = (orders: Entry[], refunds: Refund[]) => {
  const returned = new Map<string, number>();
  for (const r of refunds)
    if (r.status === "succeeded")
      returned.set(r.orderId, (returned.get(r.orderId) ?? 0) + r.amount);
  const totals = new Map<string, { paid: number; returned: number }>();
  for (const o of orders) {
    if (o.state !== "paid") continue;
    const t = totals.get(o.item.currency) ?? { paid: 0, returned: 0 };
    t.paid += o.item.amount;
    t.returned += returned.get(o.id) ?? 0;
    totals.set(o.item.currency, t);
  }
  return [...totals].map(([currency, t]) => ({
    currency,
    ...t,
    net: t.paid - t.returned,
  }));
};
