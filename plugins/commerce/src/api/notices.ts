import { buildNotificationType } from "@vitnode/api/lib/notifications/registry";
import { z } from "zod";

import type { Ctx, Db } from "./common";
const schema = z.object({
  name: z.string(),
  action: z.enum(["created", "paid", "refunded"]),
});
export const notice = buildNotificationType({
  id: "commerce.order",
  icon: "receipt",
  version: 1,
  schema,
  category: "account",
  label: "@vitnode/commerce.notifications.label",
  description: "@vitnode/commerce.notifications.desc",
  defaults: { email: "none", inApp: true },
  present: ({ data, t }) => ({
    target: "/commerce/orders",
    title: t("@vitnode/commerce.notifications." + data.action, {
      name: data.name,
    }),
  }),
});
export const notify = async (
  c: Ctx,
  tx: Db,
  userId: number,
  id: string,
  action: z.infer<typeof schema>["action"],
  name: string,
) => {
  await c.get("notifications").publish({
    type: notice,
    actorId: null,
    recipients: [userId],
    tx,
    data: { action, name },
    idempotencyKey: "commerce:" + action + ":" + id,
  });
};
