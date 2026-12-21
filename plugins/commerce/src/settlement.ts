import { manifest } from "./manifest.gen";
export const settlementState = (
  p: {
    amount: number;
    currency: string;
    livemode: boolean | null;
    pluginId: string;
    providerId: string;
    providerType: string;
    reference: string;
    status: string;
    userId: number | null;
  },
  o: {
    id: string;
    item: { amount: number; currency: string };
    providerId: string | null;
    providerType: string | null;
    state: string;
  },
  userId: null | number,
) => {
  if (
    !userId ||
    userId !== p.userId ||
    p.pluginId !== manifest.id ||
    p.reference !== "order:" + o.id ||
    p.status !== "succeeded" ||
    p.livemode === true ||
    p.providerId !== o.providerId ||
    p.providerType !== o.providerType ||
    p.amount !== o.item.amount ||
    p.currency !== o.item.currency.toLowerCase() ||
    !o.item.amount
  )
    return "review";
  return o.state === "paid" ? "overpaid" : "accepted";
};
