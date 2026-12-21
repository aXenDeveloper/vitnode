import { definePluginRoutes, lazy, page } from "@vitnode/core/routing";
export const routes = definePluginRoutes([
  page("/commerce", {
    requires: "authenticated",
    component: lazy(() => import("./pages/purchases")),
    messages: ["@vitnode/commerce.ui", "@vitnode/commerce.admin.nav"],
  }),
  page("/admin/commerce/products", {
    area: "admin",
    component: lazy(() => import("./pages/products")),
    messages: ["@vitnode/commerce.ui", "@vitnode/commerce.admin.nav"],
  }),
  page("/admin/commerce", {
    area: "admin",
    component: lazy(() => import("./pages/settings")),
    messages: ["@vitnode/commerce.ui", "@vitnode/commerce.admin.nav"],
  }),
]);
