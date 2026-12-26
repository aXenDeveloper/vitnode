import { definePluginRoutes, lazy, page } from "@vitnode/core/routing";
export const routes = definePluginRoutes([
  page("/hr", {
    requires: "authenticated",
    component: lazy(() => import("./pages/me")),
    messages: ["@vitnode/hr"],
  }),
  page("/hr/team", {
    requires: "authenticated",
    component: lazy(() => import("./pages/team")),
    messages: ["@vitnode/hr"],
  }),
  page("/admin/hr", {
    area: "admin",
    component: lazy(() => import("./pages/admin")),
    messages: ["@vitnode/hr"],
  }),
]);
