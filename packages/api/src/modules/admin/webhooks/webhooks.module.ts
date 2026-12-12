import { buildModule } from "@/builders";

import {
  rotateWebhookSecretAdminRoute,
  testWebhookAdminRoute,
} from "./routes/actions.route";
import { createWebhookAdminRoute } from "./routes/create.route";
import {
  listWebhookDeliveriesAdminRoute,
  redeliverWebhookAdminRoute,
} from "./routes/deliveries.route";
import {
  listWebhookEventsAdminRoute,
  listWebhooksAdminRoute,
  showWebhookAdminRoute,
} from "./routes/list.route";
import {
  deleteWebhookAdminRoute,
  updateWebhookAdminRoute,
} from "./routes/update.route";

/** AdminCP -> System -> Webhooks. `/events` is registered before `/{id}`, which would otherwise match it. */
export const webhooksAdminModule = buildModule({
  name: "webhooks",
  routes: [
    listWebhooksAdminRoute,
    listWebhookEventsAdminRoute,
    createWebhookAdminRoute,
    redeliverWebhookAdminRoute,
    showWebhookAdminRoute,
    updateWebhookAdminRoute,
    deleteWebhookAdminRoute,
    rotateWebhookSecretAdminRoute,
    testWebhookAdminRoute,
    listWebhookDeliveriesAdminRoute,
  ],
});
