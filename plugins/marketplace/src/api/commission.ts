/** Reprice the remaining amount on every correction, never round the refund in isolation. */
export const commission = (remaining: number, bps: number) => {
  if (
    !Number.isSafeInteger(remaining) ||
    remaining < 0 ||
    remaining > 99999999 ||
    !Number.isInteger(bps) ||
    bps < 0 ||
    bps > 10000
  )
    throw new RangeError("Invalid sale terms");
  return Math.floor((remaining * bps + 5000) / 10000);
};
interface Sale {
  currency: string;
  amount: number;
  refunded: number;
  fee: number;
  automatic: boolean;
  held: boolean;
}
interface Payout {
  currency: string;
  amount: number;
  status: "requested" | "paid" | "rejected";
}
const empty = (currency: string) => ({
  currency,
  gross: 0,
  refunded: 0,
  fees: 0,
  available: 0,
  pending: 0,
  paid: 0,
  held: 0,
});
/** A correction after a payout may leave a negative balance. Never hide that debt. */
export const balances = (sales: Sale[], payouts: Payout[]) => {
  const result = new Map<string, ReturnType<typeof empty>>();
  const account = (currency: string) => {
    const balance = result.get(currency) ?? empty(currency);
    result.set(currency, balance);
    return balance;
  };
  for (const row of sales) {
    const b = account(row.currency);
    const net = row.amount - row.refunded - row.fee;
    b.gross += row.amount;
    b.refunded += row.refunded;
    b.fees += row.fee;
    if (row.automatic) b.paid += net;
    else if (row.held) b.held += net;
    else b.available += net;
  }
  for (const row of payouts) {
    if (row.status === "rejected") continue;
    const b = account(row.currency);
    b.available -= row.amount;
    if (row.status === "paid") b.paid += row.amount;
    else b.pending += row.amount;
  }
  return [...result.values()];
};
