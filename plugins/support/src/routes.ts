import { definePluginRoutes, lazy, page } from "@vitnode/core/routing";

export const routes = definePluginRoutes([
  page("/support", {
    component: lazy(() => import("./pages/inbox")),
    messages: ["@vitnode/support.inbox"],
  }),
  page("/support/staff", {
    component: lazy(() => import("./pages/staff")),
    messages: ["@vitnode/support.inbox"],
  }),
]);
