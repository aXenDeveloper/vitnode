import {
  paymentExpiredEvent,
  paymentFailedEvent,
  paymentSucceededEvent,
} from "@/events/payments";
import { buildEventListener } from "@/lib/events";
import { applyRolePaymentStatus, rolePurchaseIdOf } from "@/lib/role-store";
import { manifest } from "@/manifest";

const listenerFor = (
  name: string,
  event:
    | typeof paymentExpiredEvent
    | typeof paymentFailedEvent
    | typeof paymentSucceededEvent,
  paymentStatus: "expired" | "failed" | "succeeded",
) =>
  buildEventListener({
    event,
    name,
    handler: async (c, payload) => {
      if (payload.pluginId !== manifest.id) return;
      const purchaseId = rolePurchaseIdOf(payload.reference);
      if (!purchaseId) return;
      await applyRolePaymentStatus(c, { paymentStatus, purchaseId });
    },
  });

/** Role store purchases follow their payment: granted when paid, closed when not. */
export const rolePaymentListeners = [
  listenerFor("role-store-paid", paymentSucceededEvent, "succeeded"),
  listenerFor("role-store-failed", paymentFailedEvent, "failed"),
  listenerFor("role-store-expired", paymentExpiredEvent, "expired"),
];
