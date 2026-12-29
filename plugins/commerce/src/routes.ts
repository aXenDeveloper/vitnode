import { definePluginRoutes, lazy, page } from "@vitnode/core/routing";
export const routes = definePluginRoutes([
  page("/admin/commerce/customers", {
    area: "admin",
    component: lazy(() => import("./pages/customers")),
    messages: ["@vitnode/commerce.ui", "@vitnode/commerce.admin.nav"],
  }),
  page("/admin/commerce/orders", {
    area: "admin",
    component: lazy(() => import("./pages/orders")),
    messages: ["@vitnode/commerce.ui", "@vitnode/commerce.admin.nav"],
  }),
  page("/commerce", {
    component: lazy(() => import("./pages/storefront")),
    messages: ["@vitnode/commerce.ui"],
  }),
  page("/commerce/products/:id", {
    component: lazy(() => import("./pages/storefront")),
    messages: ["@vitnode/commerce.ui"],
  }),
  page("/commerce/orders", {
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
